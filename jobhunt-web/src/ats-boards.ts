// Public board formats and completeness checks follow the JH-044 Apps Script adapters.
export interface Board {
  provider: 'ashby' | 'greenhouse';
  board_token: string;
  company_id: number;
}

interface Posting {
  id: string;
  title: string;
  canonicalUrl: string;
  applyUrl: string;
  originalUrl?: string; // Exact tracker match only, never persisted as the application link.
  location: string | null;
}

type BoardRequest = (url: string, init: RequestInit) => Promise<Response>;
export class BoardError extends Error {
  readonly code: 'not_found' | 'timeout' | 'rate_limit' | 'request' | 'invalid_response' | 'limit';
  constructor(message: string, code: BoardError['code']) {
    super(message);
    this.code = code;
  }
}
const MAX_BOARD_BYTES = 2 * 1024 * 1024;
const MAX_JOBS = 500;
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const ashbyPath = new RegExp('^/([a-z0-9_-]+)/(' + uuid + ')(?:/apply|/application)?/?$', 'i');

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid ATS board record');
  return value as Record<string, unknown>;
}

function httpsUrl(value: unknown): URL {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('Invalid ATS posting URL');
  return url;
}

function ashbyId(url: URL, board: string): string {
  const match = ashbyPath.exec(url.pathname);
  if (url.hostname !== 'jobs.ashbyhq.com' || match?.[1].toLowerCase() !== board) throw new Error('Ashby board mismatch');
  return match[2].toLowerCase();
}

function greenhouseUrl(value: unknown, token: string, id: string): string {
  // Only upgrade the two verified HTTP templates. Their hosted URLs redirect back to HTTP.
  if ((token === 'circleci' && value === `http://www.circleci.com/careers/jobs/${id}/?gh_jid=${id}`) ||
      (token === 'squarespace' && value === `http://www.squarespace.com/about/careers?gh_jid=${id}`)) {
    return value.replace('http:', 'https:');
  }
  const url = httpsUrl(value);
  const ids = url.searchParams.getAll('gh_jid');
  if (ids.some(value => value !== id)) throw new Error('Greenhouse posting mismatch');
  if (['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(url.hostname) &&
      url.pathname.replace(/\/$/, '').toLowerCase() !== '/' + token + '/jobs/' + id) {
    throw new Error('Greenhouse board mismatch');
  }
  return url.href;
}

function normalizeBoard(board: Board, payload: unknown): Posting[] {
  const data = record(payload);
  const jobs = data.jobs;
  const meta = data.meta == null ? {} : record(data.meta);
  if (!Array.isArray(jobs) || jobs.length > MAX_JOBS || data.next || data.nextPage || meta.next ||
      (data.errors != null && (!Array.isArray(data.errors) || data.errors.length > 0)) ||
      (board.provider === 'ashby' ? String(data.apiVersion) !== '1' : meta.total !== jobs.length)) {
    throw new BoardError('Incomplete or oversized ATS board', Array.isArray(jobs) && jobs.length > MAX_JOBS ? 'limit' : 'invalid_response');
  }
  const token = board.board_token.toLowerCase();
  const seen = new Set<string>();
  const postings: Posting[] = [];
  for (const item of jobs) {
    const job = record(item);
    if (typeof job.title !== 'string' || !job.title.trim()) throw new Error('Missing posting title');
    let id: string, canonicalUrl: string, applyUrl: string;
    let originalUrl: string | undefined;
    let location: unknown;
    if (board.provider === 'ashby') {
      id = ashbyId(httpsUrl(job.jobUrl), token);
      const url = httpsUrl(job.applyUrl);
      if (ashbyId(url, token) !== id || typeof job.isListed !== 'boolean' ||
          (job.id !== undefined && (typeof job.id !== 'string' || job.id.toLowerCase() !== id))) {
        throw new Error('Invalid Ashby posting');
      }
      canonicalUrl = 'https://jobs.ashbyhq.com/' + token + '/' + id;
      applyUrl = url.href;
      location = job.location;
    } else {
      if (typeof job.id !== 'number' || !Number.isSafeInteger(job.id) || job.id <= 0) throw new Error('Invalid Greenhouse ID');
      id = String(job.id);
      canonicalUrl = 'https://job-boards.greenhouse.io/' + token + '/jobs/' + id;
      applyUrl = canonicalUrl;
      if (job.absolute_url != null) {
        applyUrl = greenhouseUrl(job.absolute_url, token, id);
        if (typeof job.absolute_url === 'string' && job.absolute_url.startsWith('http:')) originalUrl = job.absolute_url;
      }
      location = job.location == null ? null : record(job.location).name;
    }
    if (seen.has(id)) throw new Error('Duplicate posting identity in board');
    seen.add(id);
    if (board.provider === 'ashby' && !job.isListed) continue;
    postings.push({ id, title: job.title.trim(), canonicalUrl, applyUrl, originalUrl, location: typeof location === 'string' ? location : null });
  }
  return postings;
}

export async function fetchBoard(board: Board, request: BoardRequest = fetch): Promise<Posting[]> {
  const token = encodeURIComponent(board.board_token);
  const url = board.provider === 'ashby'
    ? 'https://api.ashbyhq.com/posting-api/job-board/' + token
    : 'https://boards-api.greenhouse.io/v1/boards/' + token + '/jobs';
  const signal = AbortSignal.timeout(15_000);
  let bytes: Uint8Array;
  try {
    const response = await request(url, { redirect: 'error', signal });
    if (response.status !== 200 || !response.body) {
      const status = response.status;
      const code = status === 404 || status === 410 ? 'not_found' : status === 429 ? 'rate_limit'
        : status === 408 || status === 504 ? 'timeout' : status === 200 ? 'invalid_response' : 'request';
      throw new BoardError('ATS board HTTP ' + status, code);
    }
    bytes = await readBoard(response.body);
  } catch (error) {
    if (error instanceof BoardError) throw error;
    const timeout = signal.aborted || (error instanceof Error && error.name === 'TimeoutError');
    throw new BoardError(error instanceof Error ? error.message : 'Request failed', timeout ? 'timeout' : 'request');
  }
  try {
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
    return normalizeBoard(board, payload);
  } catch (error) {
    if (error instanceof BoardError) throw error;
    throw new BoardError(error instanceof Error && !(error instanceof SyntaxError) ? error.message : 'Invalid ATS board JSON', 'invalid_response');
  }
}

async function readBoard(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  let bytes = 0;
  // Bound storage independently of chunk count and the advertised Content-Length.
  const buffer = new Uint8Array(MAX_BOARD_BYTES);
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (part.value.byteLength > MAX_BOARD_BYTES - bytes) throw new BoardError('ATS board exceeds byte limit', 'limit');
      buffer.set(part.value, bytes);
      bytes += part.value.byteLength;
    }
  } finally {
    await reader.cancel();
  }
  return buffer.subarray(0, bytes);
}
