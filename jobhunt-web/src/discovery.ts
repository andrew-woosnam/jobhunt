import { fetchBoard, type Board } from './ats-boards';
import { novelPostings } from './discovery-sql';

const MAX_INSERTS = 12;

export async function discoverApprovedBoard(db: D1Database, request?: Parameters<typeof fetchBoard>[1]) {
  // Rotate even if a board times out or fails validation, so another board gets the next pass.
  const now = new Date().toISOString();
  const board = await db.prepare(`UPDATE discovery_boards SET last_attempt_at=?
    WHERE (provider, board_token) = (
      SELECT b.provider,b.board_token FROM discovery_boards b JOIN companies c ON c.id=b.company_id
      WHERE c.approved=1 ORDER BY b.last_attempt_at, b.provider, b.board_token LIMIT 1
    ) RETURNING provider, board_token, company_id`).bind(now).first<Board>();
  if (!board) return { status: 'idle', boardsChecked: 0, added: 0, duplicates: 0, deferred: 0 };

  let postings: Awaited<ReturnType<typeof fetchBoard>>;
  try {
    postings = await fetchBoard(board, request);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Request failed';
    throw new Error('Discovery failed for ' + board.provider + '/' + board.board_token + ': ' + reason);
  }
  const identity = [board.provider, board.board_token, board.company_id];
  const snapshot = JSON.stringify(postings);
  // D1 limits each bound string to 2,000,000 bytes, independently of the raw response.
  if (new TextEncoder().encode(snapshot).byteLength > 2_000_000) throw new Error('Normalized board exceeds D1 byte limit');
  const bindings = [...identity, snapshot, board.provider, board.board_token];
  // One transaction rechecks the mapping and approval after the fetch, counts and inserts.
  const [counts, inserted] = await db.batch<{ approved: number; available: number }>([
    db.prepare(novelPostings + ` SELECT EXISTS(SELECT 1 FROM board) AS approved, count(*) AS available FROM novel`).bind(...bindings),
    db.prepare(novelPostings + ` INSERT INTO discovered_postings
      (provider, board_token, posting_id, company_id, title, apply_url, location, discovered_at)
      SELECT ?, ?, json_extract(posting,'$.id'), company_id, json_extract(posting,'$.title'),
        json_extract(posting,'$.applyUrl'), json_extract(posting,'$.location'), ?
      FROM novel ORDER BY json_extract(posting,'$.id') LIMIT ?`)
      .bind(...bindings, board.provider, board.board_token, now, MAX_INSERTS),
  ]);
  const { approved, available } = counts.results[0];
  if (!approved) return { status: 'ineligible', boardsChecked: 1, added: 0, duplicates: 0, deferred: 0 };
  const added = inserted.meta.changes;
  return { status: 'ok', boardsChecked: 1, added, duplicates: postings.length - available, deferred: available - added };
}
