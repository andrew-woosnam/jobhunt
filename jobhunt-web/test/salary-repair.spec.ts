import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { expect, it } from 'vitest';

it('fills verified salary gaps together and preserves saved ranges and listing notes', async () => {
  const { DB, TEST_MIGRATIONS, TEST_SALARY_REPAIR } = env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
    TEST_SALARY_REPAIR: string;
  };
  await applyD1Migrations(DB, TEST_MIGRATIONS);
  await DB.batch([
    DB.prepare("INSERT INTO companies(id,name) VALUES(901,'Synthetic Salary Company')"),
    DB.prepare(`INSERT INTO listings(id,company_id,title,apply_url,salary_min,salary_max,notes) VALUES
      (901,901,'First','https://example.com/pay/1',NULL,NULL,'Keep this note'),
      (902,901,'Second','https://example.com/pay/2',NULL,NULL,NULL),
      (903,901,'Existing','https://example.com/pay/3',120000,150000,NULL)`),
  ]);
  const rows = [
    { id: 901, url: 'https://example.com/pay/1', min: 100000, max: 140000 },
    { id: 902, url: 'https://example.com/pay/2', min: 125000, max: 165000 },
  ];
  const repair = async (values: typeof rows) => (await DB.prepare(TEST_SALARY_REPAIR).bind(JSON.stringify(values)).all<{id:number}>()).results;
  try {
    expect(await repair([rows[0], { ...rows[1], url: 'https://example.com/pay/unmatched' }])).toEqual([]);
    expect(await repair([rows[0], { ...rows[1], id: 903, url: 'https://example.com/pay/3' }])).toEqual([]);
    expect(await repair([rows[0], { ...rows[1], max: 1 }])).toEqual([]);
    expect(await repair([...rows, rows[0]])).toEqual([]);
    expect(await repair(rows)).toEqual(expect.arrayContaining([{ id: 901 }, { id: 902 }]));
    expect(await repair(rows)).toEqual([]);
    expect((await DB.prepare('SELECT salary_min,salary_max,notes FROM listings WHERE company_id=901 ORDER BY id').all()).results).toEqual([
      { salary_min: 100000, salary_max: 140000, notes: 'Keep this note' },
      { salary_min: 125000, salary_max: 165000, notes: null },
      { salary_min: 120000, salary_max: 150000, notes: null },
    ]);
  } finally {
    await DB.batch([DB.prepare('DELETE FROM listings WHERE company_id=901'), DB.prepare('DELETE FROM companies WHERE id=901')]);
  }
});
