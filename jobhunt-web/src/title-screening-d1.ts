import { screenTitle, type TitleScreening } from './title-screening';

// Increment when screenTitle changes. Older workers must never downgrade a newer result.
export const SCREENING_VERSION = 1;
const MAX_POSTINGS = 12;

interface Posting {
  provider: string;
  board_token: string;
  posting_id: string;
  title: string;
  screening_version: number | null;
}

/** One local title-screening pass, independent of board retrieval and scheduling. */
export async function screenOutstandingPostings(db: D1Database, { limit = MAX_POSTINGS }: { limit?: number } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_POSTINGS) {
    throw new RangeError(`limit must be 1-${MAX_POSTINGS}`);
  }

  const { results } = await db.prepare(`SELECT provider, board_token, posting_id, title, screening_version
    FROM discovered_postings WHERE coalesce(screening_version, -1) < ?
    ORDER BY coalesce(screening_version, -1), discovered_at, provider, board_token, posting_id
    LIMIT ?`).bind(SCREENING_VERSION, limit).all<Posting>();
  const counts = { screened: 0, retained: 0, excluded: 0 };
  if (!results.length) return counts;

  // Recheck both inputs at write time. Concurrent edits or another pass can win the race.
  const update = db.prepare(`UPDATE discovered_postings
    SET screening_decision = ?, exclusion_reason = ?, screening_version = ?
    WHERE provider = ? AND board_token = ? AND posting_id = ? AND title = ? AND screening_version IS ?
    RETURNING screening_decision`);
  const writes = await db.batch<{ screening_decision: TitleScreening['decision'] }>(results.map(posting => {
    const { decision, reason } = screenTitle(posting.title);
    return update.bind(decision, reason, SCREENING_VERSION, posting.provider, posting.board_token,
      posting.posting_id, posting.title, posting.screening_version);
  }));
  for (const write of writes) {
    const saved = write.results[0];
    if (!saved) continue;
    counts.screened++;
    if (saved.screening_decision === 'retain') counts.retained++;
    else counts.excluded++;
  }
  return counts;
}
