import { BoardError, fetchBoard, type Board } from './ats-boards';
import { novelPostings } from './discovery-sql';

const MAX_INSERTS = 12;
const HOUR = 60 * 60_000;
const LEASE = 15 * 60_000;
export const REFRESH = 48 * HOUR;
const FAILURE_RETRY = 6 * HOUR;
const DEFERRED_RETRY = 2 * HOUR;

const iso = (ms: number) => new Date(ms).toISOString();
const ownsClaim = 'provider=? AND board_token=? AND company_id=? AND attempt_token=? AND next_check_at>?';

export async function discoverApprovedBoard(
  db: D1Database, request?: Parameters<typeof fetchBoard>[1], now = Date.now,
) {
  const start = now();
  const token = crypto.randomUUID();
  // Claim in one statement. A killed invocation leaves the board eligible after the lease.
  const board = await db.prepare(`UPDATE discovery_boards SET last_attempt_at=?, next_check_at=?, attempt_token=?
    WHERE (provider, board_token) = (
      SELECT b.provider,b.board_token FROM discovery_boards b JOIN companies c ON c.id=b.company_id
      WHERE c.approved=1 AND (b.next_check_at IS NULL OR b.next_check_at<=?)
      ORDER BY b.next_check_at, b.last_attempt_at, b.provider, b.board_token LIMIT 1
    ) RETURNING provider, board_token, company_id`)
    .bind(iso(start), iso(start + LEASE), token, iso(start))
    .first<Board>();
  if (!board) return { status: 'idle', boardsChecked: 0, added: 0, duplicates: 0, deferred: 0 };

  const identity = [board.provider, board.board_token, board.company_id];
  let writing = false;
  try {
    const postings = await fetchBoard(board, request);
    const snapshot = JSON.stringify(postings);
    // D1 limits each bound string to 2,000,000 bytes, independently of the raw response.
    if (new TextEncoder().encode(snapshot).byteLength > 2_000_000) throw new BoardError('Normalized board exceeds D1 byte limit', 'limit');

    const bindings = [...identity, snapshot, board.provider, board.board_token];
    const end = now();
    const checkedAt = iso(end);
    const claim = [...identity, token, checkedAt];
    // Recheck approval and ownership in both statements. Count what remains after the
    // bounded insert so an exact-limit or empty pass commits success in the same batch.
    writing = true;
    const [inserted, saved] = await db.batch<{ deferred: number }>([
      db.prepare(novelPostings + ` INSERT INTO discovered_postings
        (provider, board_token, posting_id, company_id, title, apply_url, location, discovered_at)
        SELECT ?, ?, json_extract(posting,'$.id'), company_id, json_extract(posting,'$.title'),
          json_extract(posting,'$.applyUrl'), json_extract(posting,'$.location'), ?
        FROM novel WHERE EXISTS (SELECT 1 FROM discovery_boards WHERE ${ownsClaim})
        ORDER BY json_extract(posting,'$.id') LIMIT ?`)
        .bind(...bindings, board.provider, board.board_token, checkedAt, ...claim, MAX_INSERTS),
      db.prepare(novelPostings + `, remaining AS MATERIALIZED (SELECT count(*) AS n FROM novel)
        UPDATE discovery_boards SET attempt_token=NULL, last_error_code=NULL,
          last_result=CASE WHEN (SELECT n FROM remaining)=0 THEN 'success' ELSE 'deferred' END,
          last_success_at=CASE WHEN (SELECT n FROM remaining)=0 THEN ? ELSE last_success_at END,
          next_check_at=CASE WHEN (SELECT n FROM remaining)=0 THEN ? ELSE ? END
        WHERE ${ownsClaim} AND EXISTS (SELECT 1 FROM board)
        RETURNING (SELECT n FROM remaining) AS deferred`)
        .bind(...bindings, checkedAt, iso(end + REFRESH), iso(end + DEFERRED_RETRY), ...claim),
    ]);
    if (!saved.results.length) return { status: 'ineligible', boardsChecked: 1, added: 0, duplicates: 0, deferred: 0 };
    const { deferred } = saved.results[0];
    const added = inserted.meta.changes;
    return { status: deferred ? 'deferred' : 'ok', boardsChecked: 1, added, duplicates: postings.length - added - deferred, deferred };
  } catch (error) {
    // A lost response to a committed batch must not replace its result with a failure.
    const end = now();
    const code = writing ? 'database' : error instanceof BoardError ? error.code : null;
    await db.prepare(`UPDATE discovery_boards SET last_result='failed', last_error_code=?, next_check_at=?, attempt_token=NULL
      WHERE ${ownsClaim} AND EXISTS (SELECT 1 FROM companies WHERE id=discovery_boards.company_id AND approved=1)`)
      .bind(code, iso(end + FAILURE_RETRY), ...identity, token, iso(end)).run();
    const reason = error instanceof Error ? error.message : 'Request failed';
    throw new Error('Discovery failed for ' + board.provider + '/' + board.board_token + ': ' + reason);
  }
}
