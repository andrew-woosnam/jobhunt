import { REFRESH } from './discovery';
import { SCREENING_VERSION } from './title-screening';
import { queueWhere } from './workspace';

interface BoardRow {
  company_id: number;
  provider: string;
  board_token: string;
  last_success_at: string | null;
  last_attempt_at: string | null;
  last_result: 'success' | 'deferred' | 'failed' | null;
  last_error_code: string | null;
  next_check_at: string | null;
  claimed: number;
}

function boardState(board: BoardRow, now: number) {
  const success = Date.parse(board.last_success_at ?? '');
  const recent = success <= now && now - success < REFRESH;
  if (board.claimed) {
    if (!(Date.parse(board.next_check_at ?? '') > now)) return 'interrupted';
    return recent ? 'active' : 'refreshing';
  }
  if (board.last_result === 'failed' || board.last_result === 'deferred') return board.last_result;
  if (!Number.isFinite(success) || success > now) return 'waiting';
  return recent ? 'recent' : 'due';
}

// Keep the most consequential exception first, independently of the oldest success.
const priority = ['failed', 'interrupted', 'deferred', 'waiting', 'due', 'refreshing', 'active', 'recent'];

export function monitoring<T extends BoardRow>(approved: number | null, rows: T[], now: number) {
  const boards = rows.map(row => ({
    ...row,
    state: approved === 1 ? boardState(row, now) : 'disabled',
  })).sort((a, b) => priority.indexOf(a.state) - priority.indexOf(b.state));
  const successes = boards.map(b => Date.parse(b.last_success_at ?? ''));
  const lastSuccess = successes.length && successes.every(time => time <= now) ? Math.min(...successes) : null;
  const status = approved !== 1 ? (approved === 0 ? 'excluded' : 'unreviewed')
    : !boards.length ? 'missing'
    : ['recent', 'active'].includes(boards[0].state) ? 'current' : 'attention';
  return { boards, status, lastSuccess };
}

export async function companyDirectory(db: D1Database) {
  const [companies, boards, listings] = await db.batch([
    db.prepare('SELECT id,name,approved,careers_url,description,notes FROM companies ORDER BY name COLLATE NOCASE,id'),
    db.prepare(`SELECT b.company_id,b.provider,b.board_token,b.last_attempt_at,b.last_success_at,b.last_result,
        b.last_error_code,b.next_check_at,b.attempt_token IS NOT NULL AS claimed,
        count(p.posting_id) AS discovered,
        count(*) FILTER (WHERE p.screening_version >= ?1 AND p.screening_decision='retain') AS retained,
        count(*) FILTER (WHERE p.screening_version >= ?1 AND p.screening_decision='exclude') AS excluded
      FROM discovery_boards b LEFT JOIN discovered_postings p
        ON p.provider=b.provider AND p.board_token=b.board_token
      GROUP BY b.provider,b.board_token ORDER BY b.provider,b.board_token`).bind(SCREENING_VERSION),
    db.prepare(`SELECT l.company_id,l.id,l.title FROM listings l WHERE ${queueWhere} ORDER BY l.title COLLATE NOCASE,l.id`),
  ]);
  const now = Date.now();
  type Enrollment = BoardRow & { discovered: number; retained: number; excluded: number };
  const enrollments = Map.groupBy(boards.results as Enrollment[], b => b.company_id);
  const queue = Map.groupBy(listings.results as { company_id: number; id: number; title: string }[], l => l.company_id);
  return {
    now,
    companies: (companies.results as { id: number; approved: number | null }[]).map(company => ({
      ...company,
      ...monitoring(company.approved, enrollments.get(company.id) ?? [], now),
      queue: queue.get(company.id) ?? [],
    })),
  };
}
