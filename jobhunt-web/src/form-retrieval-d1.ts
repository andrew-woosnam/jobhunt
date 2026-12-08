import { retrieveForm } from './form-retrieval';

// No route or schedule: callers explicitly supply a local/test or operational binding.
const MAX_LISTINGS = 3;
const MAX_QUESTIONS = 200;
const MAX_FORM_BYTES = 256 * 1024;
const incomplete = `(f.listing_id IS NULL OR (f.status = 'Retrieved' AND (
  f.field_count IS NULL OR f.field_count != (SELECT count(*) FROM application_questions q WHERE q.listing_id=l.id)
  OR EXISTS (SELECT 1 FROM application_questions q WHERE q.listing_id=l.id
    AND (q.type IS NULL OR q.required IS NULL OR q.instructions IS NULL OR q.options IS NULL)))))`;

export interface RetrievalBatchOptions {
  limit?: number;
  request?: Parameters<typeof retrieveForm>[1];
  now?: () => Date;
}
export interface RetrievalResult {
  listingId: number;
  status: 'Retrieved' | 'Failed' | 'Unsupported ATS';
}

/** One bounded incremental pass. Failed outcomes require explicit recovery (JH-040).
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
      AND ${incomplete}
    ORDER BY CASE coalesce(l.fit_override,l.assessed_fit) WHEN 'Strong' THEN 0 WHEN 'Good' THEN 1 WHEN 'Stretch' THEN 2 ELSE 3 END, l.id
    LIMIT ?`).bind(limit).all<{ id: number; apply_url: string }>();
  const results: RetrievalResult[] = [];
  for (const listing of listings.results) {
    const checkedAt = (options.now?.() ?? new Date()).toISOString();
    await db.prepare(`INSERT INTO application_forms(listing_id,status,checked_at,field_count,error)
      VALUES (?,'Failed',?,NULL,'Retrieval interrupted or incomplete')
      ON CONFLICT(listing_id) DO UPDATE SET status='Failed',checked_at=excluded.checked_at,field_count=NULL,error=excluded.error`)
      .bind(listing.id, checkedAt).run();
    try {
      // Bound wall time and body bytes, including when a fixture request is supplied.
      const request: NonNullable<RetrievalBatchOptions['request']> = async (url, init) => {
        const response = await (options.request ?? fetch)(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
        if (!response.ok) return response;
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Missing form body');
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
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
        await db.prepare("UPDATE application_forms SET status='Unsupported ATS',error=NULL WHERE listing_id=?").bind(listing.id).run();
        results.push({ listingId: listing.id, status: 'Unsupported ATS' });
        continue;
      }
      if (questions.length > MAX_QUESTIONS) throw new Error('Form exceeds question limit');
      const json = JSON.stringify(questions);
      await db.batch([
        db.prepare(`INSERT INTO application_questions(listing_id,field_id,position,question,type,required,instructions,options)
          SELECT ?,json_extract(value,'$.id'),CAST(key AS INTEGER),json_extract(value,'$.title'),
            json_extract(value,'$.type'),json_extract(value,'$.required'),json_extract(value,'$.description'),json_extract(value,'$.options')
          FROM json_each(?) WHERE true
          ON CONFLICT(listing_id,field_id) DO UPDATE SET position=excluded.position,question=excluded.question,
            type=excluded.type,required=excluded.required,instructions=excluded.instructions,options=excluded.options`)
          .bind(listing.id, json),
        // Extra historical identities are deliberately retained, and prevent success.
        db.prepare(`UPDATE application_forms SET
          status=CASE WHEN (SELECT count(*) FROM application_questions WHERE listing_id=?)=? THEN 'Retrieved' ELSE 'Failed' END,
          field_count=?,error=CASE WHEN (SELECT count(*) FROM application_questions WHERE listing_id=?)=? THEN NULL ELSE 'Stored question identities differ; review required' END
          WHERE listing_id=?`).bind(listing.id, questions.length, questions.length, listing.id, questions.length, listing.id),
      ]);
      const form = await db.prepare('SELECT status FROM application_forms WHERE listing_id=?').bind(listing.id).first<{status: RetrievalResult['status']}>();
      results.push({ listingId: listing.id, status: form!.status });
    } catch {
      // Do not persist external response bodies/errors in the operational metadata.
      // If this write also fails, the preflight invalidation still prevents false success.
      await db.prepare("UPDATE application_forms SET status='Failed',field_count=NULL,error='Retrieval or persistence failed; review required' WHERE listing_id=?")
        .bind(listing.id).run();
      results.push({ listingId: listing.id, status: 'Failed' });
    }
  }
  return results;
}
