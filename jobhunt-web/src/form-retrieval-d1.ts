import { retrieveForm, FormHttpError } from './form-retrieval';

// No route or schedule: callers explicitly supply a local/test or operational binding.
const MAX_LISTINGS = 3;
const MAX_QUESTIONS = 200;
const MAX_FORM_BYTES = 256 * 1024;
const retryEligible = `(f.status='Failed' AND f.retry_state='Pending' AND f.attempt_count < 3 AND f.next_retry_at <= ?)`;
const incomplete = `(f.listing_id IS NULL OR (f.status = 'Retrieved' AND (
  f.field_count IS NULL OR f.field_count != (SELECT count(*) FROM application_questions q WHERE q.listing_id=l.id)
  OR EXISTS (SELECT 1 FROM application_questions q WHERE q.listing_id=l.id
    AND (q.type IS NULL OR q.required IS NULL)))))`;

export interface RetrievalBatchOptions {
  limit?: number;
  request?: Parameters<typeof retrieveForm>[1];
  now?: () => Date;
}
export interface RetrievalResult {
  listingId: number;
  status: 'Retrieved' | 'Failed' | 'Unsupported ATS';
}

/** One bounded incremental pass. Transient failures receive at most three attempts with persisted spacing.
 * Invalidate old success before network work; a killed invocation stays fail-closed.
 * D1 batch is transactional: question writes and the final success marker commit together.
 */
export async function retrieveOutstandingForms(db: D1Database, options: RetrievalBatchOptions = {}): Promise<RetrievalResult[]> {
  const limit = options.limit ?? 1;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LISTINGS) throw new Error('limit must be 1-3');
  const listings = await db.prepare(`SELECT l.id, l.apply_url FROM listings l
    LEFT JOIN application_forms f ON f.listing_id=l.id
    WHERE l.closed_at IS NULL AND l.closed_on IS NULL AND l.dismissed_at IS NULL AND l.dismissed_on IS NULL
      AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id=l.id)
      AND (${incomplete} OR ${retryEligible})
    ORDER BY CASE coalesce(l.fit_override,l.assessed_fit) WHEN 'Strong' THEN 0 WHEN 'Good' THEN 1 WHEN 'Stretch' THEN 2 ELSE 3 END, l.id
    LIMIT ?`).bind((options.now?.() ?? new Date()).toISOString(), limit).all<{ id: number; apply_url: string }>();
  const results: RetrievalResult[] = [];
  for (const listing of listings.results) {
    const checkedAt = (options.now?.() ?? new Date()).toISOString();
    const token = crypto.randomUUID();
    const leaseUntil = new Date(Date.parse(checkedAt) + 15 * 60_000).toISOString();
    const claim = await db.prepare(`INSERT INTO application_forms(listing_id,status,checked_at,field_count,error,attempt_count,retry_state,next_retry_at,attempt_token)
      SELECT ?,'Failed',?,NULL,'Retrieval interrupted; retry after lease',1,'Pending',?,?
      FROM listings l WHERE l.id=? AND l.apply_url=?
        AND l.closed_at IS NULL AND l.closed_on IS NULL AND l.dismissed_at IS NULL AND l.dismissed_on IS NULL
        AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id=l.id)
      ON CONFLICT(listing_id) DO UPDATE SET status='Failed',checked_at=excluded.checked_at,checked_on=NULL,field_count=NULL,
        error=excluded.error,attempt_count=CASE WHEN application_forms.status='Retrieved' THEN 1 ELSE application_forms.attempt_count+1 END,
        retry_state=CASE WHEN application_forms.status!='Retrieved' AND application_forms.attempt_count+1 >= 3 THEN 'Exhausted' ELSE 'Pending' END,
        next_retry_at=CASE WHEN application_forms.status!='Retrieved' AND application_forms.attempt_count+1 >= 3 THEN NULL WHEN application_forms.status!='Retrieved' AND application_forms.attempt_count=1 THEN strftime('%Y-%m-%dT%H:%M:%fZ',excluded.checked_at,'+60 minutes') ELSE excluded.next_retry_at END,attempt_token=excluded.attempt_token
      WHERE (
        (application_forms.status='Retrieved' AND (
          application_forms.field_count IS NULL OR application_forms.field_count != (SELECT count(*) FROM application_questions WHERE listing_id=application_forms.listing_id)
          OR EXISTS (SELECT 1 FROM application_questions WHERE listing_id=application_forms.listing_id AND (type IS NULL OR required IS NULL)))) OR
        (application_forms.status='Failed' AND application_forms.attempt_count < 3 AND application_forms.retry_state='Pending' AND application_forms.next_retry_at <= ?)) RETURNING attempt_count`)
      .bind(listing.id, checkedAt, leaseUntil, token, listing.id, listing.apply_url, checkedAt).first<{attempt_count:number}>();
    if (!claim) continue;
    const attempt = claim.attempt_count;
    let transient = false;
    try {
      // Bound wall time and body bytes, including when a fixture request is supplied.
      const request: NonNullable<RetrievalBatchOptions['request']> = async (url, init) => {
        let response: Response;
        try { response = await (options.request ?? fetch)(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) }); }
        catch { transient = true; throw new Error('Network failure'); }
        if (!response.ok) transient = [408,425,429].includes(response.status) || response.status >= 500;
        if (!response.ok) return response;
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Missing form body');
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        try {
          while (true) {
            let part: ReadableStreamReadResult<Uint8Array>;
            try { part = await reader.read(); } catch { transient = true; throw new Error('Body transport failure'); }
            const { done, value } = part;
            if (done) break;
            bytes += value.byteLength;
            if (bytes > MAX_FORM_BYTES) throw new Error('Form exceeds byte limit');
            chunks.push(value);
          }
        } finally { await reader.cancel(); }
        return new Response(new Blob(chunks), { status: response.status });
      };
      const questions = await retrieveForm(listing.apply_url, request);
      if (questions === null) {
        const saved = await db.prepare("UPDATE application_forms SET status='Unsupported ATS',error=NULL,retry_state=NULL,next_retry_at=NULL,attempt_token=NULL WHERE listing_id=? AND attempt_token=?").bind(listing.id, token).run();
        if (saved.meta.changes) results.push({ listingId: listing.id, status: 'Unsupported ATS' });
        continue;
      }
      if (questions.length > MAX_QUESTIONS) throw new Error('Form exceeds question limit');
      const json = JSON.stringify(questions);
      const saved = await db.batch<{status: RetrievalResult['status']}>([
        db.prepare(`INSERT INTO application_questions(listing_id,field_id,position,question,type,required,instructions,options)
          SELECT ?,json_extract(value,'$.id'),CAST(key AS INTEGER),json_extract(value,'$.title'),
            json_extract(value,'$.type'),json_extract(value,'$.required'),json_extract(value,'$.description'),json_extract(value,'$.options')
          FROM json_each(?) WHERE EXISTS (SELECT 1 FROM application_forms WHERE listing_id=? AND attempt_token=?)
          ON CONFLICT(listing_id,field_id) DO UPDATE SET position=excluded.position,question=excluded.question,
            type=excluded.type,required=excluded.required,instructions=excluded.instructions,options=excluded.options`)
          .bind(listing.id, json, listing.id, token),
        // Extra historical identities are deliberately retained, and prevent success.
        db.prepare(`UPDATE application_forms SET
          status=CASE WHEN (SELECT count(*) FROM application_questions WHERE listing_id=?)=? THEN 'Retrieved' ELSE 'Failed' END,
          field_count=?,error=CASE WHEN (SELECT count(*) FROM application_questions WHERE listing_id=?)=? THEN NULL ELSE 'Stored question identities differ; review required' END
           ,retry_state=CASE WHEN (SELECT count(*) FROM application_questions WHERE listing_id=?)=? THEN NULL ELSE 'Review' END,
          attempt_count=CASE WHEN (SELECT count(*) FROM application_questions WHERE listing_id=?)=? THEN 0 ELSE attempt_count END,
          next_retry_at=NULL,attempt_token=NULL
          WHERE listing_id=? AND attempt_token=? RETURNING status`).bind(listing.id, questions.length, questions.length, listing.id, questions.length, listing.id, questions.length, listing.id, questions.length, listing.id, token),
      ]);
      const form = saved[1].results[0];
      if (form) results.push({ listingId: listing.id, status: form.status });
    } catch (error) {
      // Only known transport/HTTP failures retry. Schema, limits and persistence need review.
      if (error instanceof FormHttpError) transient = [408,425,429].includes(error.status) || error.status >= 500;
      const state = transient ? (attempt >= 3 ? 'Exhausted' : 'Pending') : 'Review';
      const next = state === 'Pending' ? new Date(Date.parse(checkedAt) + (attempt === 1 ? 15 : 60) * 60_000).toISOString() : null;
      const reason = transient ? 'Transient transport/HTTP failure' : 'Invalid form, terminal HTTP or persistence failure';
      const saved = await db.prepare("UPDATE application_forms SET status='Failed',field_count=NULL,error=?,retry_state=?,next_retry_at=?,attempt_token=NULL WHERE listing_id=? AND attempt_token=?")
        .bind(reason, state, next, listing.id, token).run();
      if (saved.meta.changes) results.push({ listingId: listing.id, status: 'Failed' });
    }
  }
  return results;
}
