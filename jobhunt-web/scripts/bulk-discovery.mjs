// One-off Node 24 utility. Bound parameters only, no dumps or generated SQL files.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const { fetchBoard } = require('../src/ats-boards.ts');
const { novelPostings } = require('../src/discovery-sql.ts');
const { screenTitle, SCREENING_VERSION } = require('../src/title-screening.ts');

// Only these messages are safe to print. Raw errors can contain SQL or credentials.
class Diagnostic extends Error {}

const inventory = `SELECT b.provider, b.board_token, b.company_id
  FROM discovery_boards b JOIN companies c ON c.id=b.company_id
  WHERE c.approved=1 ORDER BY b.provider, b.board_token`;
const candidates = novelPostings + `
  SELECT EXISTS(SELECT 1 FROM board) AS approved,
    json_group_array(json_extract(posting,'$.id')) AS ids FROM novel`;
// Repeat the same checks inside the insert, including approval and the company mapping.
const insert = novelPostings + `
  INSERT INTO discovered_postings (provider, board_token, posting_id, company_id, title,
    apply_url, location, discovered_at, screening_decision, exclusion_reason, screening_version)
  SELECT ?, ?, json_extract(posting,'$.id'), company_id, json_extract(posting,'$.title'),
    json_extract(posting,'$.applyUrl'), json_extract(posting,'$.location'), ?,
    json_extract(posting,'$.decision'), json_extract(posting,'$.reason'), ?
  FROM novel RETURNING posting_id, screening_decision`;

function batches(postings) {
  const groups = [];
  let group = [], bytes = 2;
  for (const posting of postings) {
    // Reserve room for the separator, decision and reason in the write payload.
    const size = Buffer.byteLength(JSON.stringify(posting)) + 128;
    if (size + 2 > 256 * 1024) throw new Error('Oversized posting');
    if (group.length === 50 || bytes + size > 256 * 1024) {
      groups.push(group);
      group = [];
      bytes = 2;
    }
    group.push(posting);
    bytes += size;
  }
  if (group.length) groups.push(group);
  return groups;
}

export async function bulkDiscovery(query, { apply = false, request = fetch } = {}) {
  const [schema] = await query(`SELECT count(*) AS columns_present FROM pragma_table_info('discovered_postings')
    WHERE name IN ('screening_decision','exclusion_reason','screening_version')`);
  const schemaReady = schema.columns_present === 3;
  if (apply && !schemaReady) throw new Diagnostic('Apply requires migration 0011. Use --dry-run to preview.');
  const boards = await query(inventory);
  const report = {
    mode: apply ? 'apply' : 'dry-run', schemaReady, screeningVersion: SCREENING_VERSION,
    boards: boards.length, additions: 0, duplicates: 0, exclusions: 0, retained: 0, failedBoards: [],
  };
  for (const board of boards) {
    const { provider, board_token, company_id } = board;
    const bindings = rows => [provider, board_token, String(company_id), JSON.stringify(rows), provider, board_token];
    let stage = 'fetch or validation';
    let added = 0;
    try {
      const postings = await fetchBoard(board, request);
      const now = new Date().toISOString();
      stage = 'batch size';
      for (const group of batches(postings)) {
        stage = 'duplicate check';
        const [match] = await query(candidates, bindings(group));
        if (!match.approved) {
          stage = 'approval or registration changed';
          throw new Error(stage);
        }
        const ids = new Set(JSON.parse(match.ids));
        const rows = group.filter(p => ids.has(p.id)).map(p => ({ ...p, ...screenTitle(p.title) }));
        report.duplicates += group.length - rows.length;
        if (!rows.length) continue;

        stage = 'write (verify by rerunning dry-run)';
        const decisions = apply
          ? (await query(insert, [...bindings(rows), provider, board_token, now, String(SCREENING_VERSION)]))
            .map(p => p.screening_decision)
          : rows.map(p => p.decision);
        added += decisions.length;
        report.additions += decisions.length;
        report.exclusions += decisions.filter(d => d === 'exclude').length;
        report.retained += decisions.filter(d => d === 'retain').length;
        if (decisions.length < rows.length) {
          // Concurrent discovery may have inserted some IDs. Never count lost approval as duplicates.
          stage = 'approval or inventory changed';
          const [check] = await query(candidates, bindings(rows));
          if (!check.approved || JSON.parse(check.ids).length) throw new Error(stage);
          report.duplicates += rows.length - decisions.length;
        }
      }
    } catch (error) {
      // Keep payloads, credentials, SQL and raw database errors out of the report.
      report.failedBoards.push({ provider, board: board_token, stage, confirmedAdditions: added,
        detail: error instanceof Diagnostic ? error.message : undefined });
    }
  }
  return report;
}

const project = join(import.meta.dirname, '..');
function wrangler(...args) {
  try {
    const cli = join(dirname(require.resolve('wrangler/package.json')), 'bin', 'wrangler.js');
    return JSON.parse(execFileSync(process.execPath, [cli, ...args, '--json'], {
      cwd: project, encoding: 'utf8', stdio: 'pipe', windowsHide: true, timeout: 30_000,
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_WRITE_LOGS: 'false' },
    }));
  } catch {
    throw new Diagnostic(`Wrangler ${args.join(' ')} failed. Check the local installation and sign in with npx wrangler login.`);
  }
}

export function remoteQuery(env = process.env, run = wrangler) {
  let { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_D1_DATABASE_ID: database, CLOUDFLARE_API_TOKEN: token } = env;
  if (!database || !account) {
    let config;
    try {
      config = require('wrangler').unstable_readConfig({ config: join(project, 'wrangler.jsonc') });
    } catch {
      throw new Diagnostic('Cannot read jobhunt-web/wrangler.jsonc. Check the configuration and local Wrangler installation.');
    }
    database ||= config.d1_databases.find(d => d.binding === 'DB' && d.database_name === 'jobhunt')?.database_id;
    account ||= config.account_id;
  }
  if (!database) throw new Diagnostic('No jobhunt DB binding. Set CLOUDFLARE_D1_DATABASE_ID.');
  if (!account) {
    const { accounts } = run('whoami');
    if (accounts?.length !== 1 || !accounts[0].id) {
      throw new Diagnostic('Wrangler did not identify exactly one account. Set CLOUDFLARE_ACCOUNT_ID.');
    }
    account = accounts[0].id;
  }
  token ||= run('auth', 'token').token;
  if (!token) throw new Diagnostic('Use Wrangler OAuth or set CLOUDFLARE_API_TOKEN.');
  const url = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account)
    + '/d1/database/' + encodeURIComponent(database) + '/query';
  return async (sql, params = []) => {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
    }).catch(() => { throw new Diagnostic('Could not reach the Cloudflare D1 API. Check network access.'); });
    if (!response.ok) {
      const hint = [401, 403].includes(response.status) ? 'Check Wrangler login and D1 permissions.'
        : response.status === 404 ? 'Check the account and database IDs.' : 'Check the database and schema.';
      throw new Diagnostic(`D1 HTTP ${response.status}. ${hint}`);
    }
    const data = await response.json().catch(() => { throw new Diagnostic('D1 returned invalid JSON.'); });
    const result = data.result?.[0];
    if (!data.success || data.result?.length !== 1 || !result?.success || !Array.isArray(result.results)) {
      throw new Diagnostic('D1 query failed. Check the target and migration 0010.');
    }
    return result.results;
  };
}

async function main() {
  const { values } = parseArgs({ options: {
    sqlite: { type: 'string' }, remote: { type: 'boolean' },
    'dry-run': { type: 'boolean' }, apply: { type: 'boolean' },
  } });
  if (values.sqlite === '' || Boolean(values.sqlite) === Boolean(values.remote) || (values.apply && values['dry-run'])) {
    throw new Diagnostic('Choose one target and one mode. ' + usage);
  }
  let db;
  try {
    if (values.sqlite) {
      const { DatabaseSync } = require('node:sqlite');
      const path = realpathSync(values.sqlite);
      const rel = relative(realpathSync(new URL('../../', import.meta.url)), path);
      if (!isAbsolute(rel) && !rel.startsWith('..' + sep)) throw new Diagnostic('Use a private database outside the repository.');
      db = new DatabaseSync(path, { readOnly: !values.apply });
    }
    const query = db ? (sql, params = []) => db.prepare(sql).all(...params) : remoteQuery();
    const report = await bulkDiscovery(query, { apply: values.apply });
    console.log(JSON.stringify(report, null, 2));
    if (report.failedBoards.length) process.exitCode = 1;
  } finally {
    db?.close();
  }
}

const usage = 'Usage: node scripts/bulk-discovery.mjs (--sqlite <private-file> | --remote) [--dry-run | --apply]';
if (import.meta.main) {
  main().catch(error => {
    if (error instanceof Diagnostic) console.error(error.message);
    else if (error.code?.startsWith('ERR_PARSE_ARGS')) console.error(usage);
    else if (['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) console.error('Cannot access the specified SQLite file.');
    else console.error('Database preflight failed. Check the target and migration 0010.');
    process.exitCode = 1;
  });
}
