import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { beforeAll, beforeEach, afterEach, it, expect } from 'vitest';
import { retrieveOutstandingForms } from '../src/form-retrieval-d1';
beforeAll(async () => applyD1Migrations(env.DB, (env as Env & { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).TEST_MIGRATIONS));
beforeEach(async () => { await env.DB.batch([
  env.DB.prepare("INSERT INTO companies(id,name) VALUES (800,'Synthetic')"),
  env.DB.prepare("INSERT INTO listings(id,company_id,title,apply_url) VALUES (800,800,'Synthetic','https://boards.greenhouse.io/synthetic/jobs/800')"),
]); });
afterEach(async () => {
  await env.DB.exec('DROP TRIGGER IF EXISTS synthetic_failure');
  await env.DB.batch(['application_questions','application_forms','applications','listings','companies'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE ${t.startsWith('application') ? 'listing_id' : 'id'}=800`)));
});
const request = async () => Response.json({ questions: ['name','why'].map(name => ({ label: name, required: true, description: 'Instructions', fields: [{ name, type: 'input_text', values: [{label:'Example',value:1}] }] })) });
const run = () => retrieveOutstandingForms(env.DB, { request });
const form = () => env.DB.prepare('SELECT * FROM application_forms WHERE listing_id=800').first();
const questions = () => env.DB.prepare('SELECT * FROM application_questions WHERE listing_id=800 ORDER BY position').all();
it('persists authoritative metadata and repeats without changes', async () => {
  expect(await run()).toEqual([{listingId:800,status:'Retrieved'}]);
  expect(await form()).toMatchObject({status:'Retrieved',field_count:2,error:null});
  const saved = (await questions()).results;
  expect(saved[0]).toMatchObject({field_id:'name',position:0,type:'input_text',required:1,instructions:'Instructions',options:'[{"label":"Example","value":1}]'});
  expect(await run()).toEqual([]);
  expect((await questions()).results).toEqual(saved);
});
it('repairs partial evidence preserving question IDs, drafts and manual dispositions', async () => {
  await env.DB.prepare("INSERT INTO application_questions(id,listing_id,field_id,position,question,draft_answer,disposition) VALUES (800,800,'why',5,'Old','Keep','Needs Input')").run();
  await env.DB.prepare("INSERT INTO application_forms(listing_id,status,field_count) VALUES (800,'Retrieved',2)").run();
  await run();
  expect((await questions()).results[1]).toMatchObject({id:800,field_id:'why',draft_answer:'Keep',disposition:'Needs Input',position:1});
  expect(await form()).toMatchObject({status:'Retrieved'});
});
it('rolls back partial writes, invalidates old success and allows explicit recovery', async () => {
  await env.DB.prepare("INSERT INTO application_forms(listing_id,status,field_count) VALUES (800,'Retrieved',2)").run();
  await env.DB.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON application_questions WHEN NEW.field_id='why' BEGIN SELECT RAISE(ABORT,'synthetic'); END");
  expect(await run()).toEqual([{listingId:800,status:'Failed'}]);
  expect((await questions()).results).toEqual([]);
  expect(await form()).toMatchObject({status:'Failed',field_count:null});
  expect(await run()).toEqual([]);
  await env.DB.exec('DROP TRIGGER synthetic_failure');
  await env.DB.prepare('DELETE FROM application_forms WHERE listing_id=800').run();
  expect(await run()).toEqual([{listingId:800,status:'Retrieved'}]);
});
it('retains obsolete identities and their drafts without claiming success', async () => {
  await env.DB.prepare("INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer) VALUES (800,'old',0,'Old','Keep')").run();
  expect(await run()).toEqual([{listingId:800,status:'Failed'}]);
  expect((await questions()).results).toHaveLength(3);
});
it.each(['closed_at','closed_on','dismissed_at','dismissed_on'])('excludes history via %s', async column => {
  await env.DB.prepare(`UPDATE listings SET ${column}=? WHERE id=800`).bind(column.endsWith('_on')?'2026-12-08':'2026-12-08T20:00:00Z').run();
  expect(await run()).toEqual([]);
});
it('excludes applied listings and failed/unsupported evidence', async () => {
  await env.DB.prepare("INSERT INTO applications(listing_id,status) VALUES (800,'Applied')").run();
  expect(await run()).toEqual([]);
  await env.DB.prepare('DELETE FROM applications WHERE listing_id=800').run();
  for (const status of ['Failed','Unsupported ATS']) {
    await env.DB.prepare('INSERT OR REPLACE INTO application_forms(listing_id,status) VALUES (800,?)').bind(status).run();
    expect(await run()).toEqual([]);
  }
});
it('records unsupported and network failures conservatively', async () => {
  expect(await retrieveOutstandingForms(env.DB,{request:async()=>{throw Error('synthetic');}})).toEqual([{listingId:800,status:'Failed'}]);
  await env.DB.prepare('DELETE FROM application_forms WHERE listing_id=800').run();
  await env.DB.prepare("UPDATE listings SET apply_url='https://example.com/unsupported' WHERE id=800").run();
  expect(await run()).toEqual([{listingId:800,status:'Unsupported ATS'}]);
});
it('bounds invocation and payload size, and supports verified empty forms', async () => {
  await expect(retrieveOutstandingForms(env.DB,{limit:4})).rejects.toThrow('limit');
  expect(await retrieveOutstandingForms(env.DB,{request:async()=>Response.json({questions:[]})})).toEqual([{listingId:800,status:'Retrieved'}]);
  await env.DB.prepare('DELETE FROM application_forms WHERE listing_id=800').run();
  expect(await retrieveOutstandingForms(env.DB,{request:async()=>new Response('x'.repeat(262145))})).toEqual([{listingId:800,status:'Failed'}]);
});
it('processes only the requested bounded increment', async () => {
  await env.DB.prepare("INSERT INTO listings(id,company_id,title,apply_url,assessed_fit) VALUES (801,800,'Next','https://boards.greenhouse.io/synthetic/jobs/801','Strong')").run();
  try {
    expect(await run()).toEqual([{listingId:801,status:'Retrieved'}]);
    expect(await form()).toBeNull();
    expect(await run()).toEqual([{listingId:800,status:'Retrieved'}]);
  } finally {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM application_questions WHERE listing_id=801'),
      env.DB.prepare('DELETE FROM application_forms WHERE listing_id=801'),
      env.DB.prepare('DELETE FROM listings WHERE id=801'),
    ]);
  }
});
it('rejects forms above the question bound before writing questions', async () => {
  const request = async () => Response.json({questions:Array.from({length:201},(_,i)=>({label:`Question ${i}`,required:false,fields:[{name:`q${i}`,type:'input_text'}]}))});
  expect(await retrieveOutstandingForms(env.DB,{request})).toEqual([{listingId:800,status:'Failed'}]);
  expect((await questions()).results).toEqual([]);
});

const at = (minutes: number) => () => new Date(Date.parse('2026-12-08T20:00:00Z') + minutes * 60_000);
it.each([408,425,429,500,503])('retries transient HTTP %s with spacing and recovers safely', async status => {
  await env.DB.prepare("INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer,disposition) VALUES (800,'why',0,'why','Keep','Needs Input')").run();
  await retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>new Response('',{status})});
  expect(await form()).toMatchObject({attempt_count:1,retry_state:'Pending',next_retry_at:'2026-12-08T20:15:00.000Z'});
  expect(await retrieveOutstandingForms(env.DB,{now:at(14),request})).toEqual([]);
  expect(await retrieveOutstandingForms(env.DB,{now:at(15),request})).toEqual([{listingId:800,status:'Retrieved'}]);
  expect(await form()).toMatchObject({attempt_count:2,retry_state:null,next_retry_at:null});
  expect((await questions()).results.find(q=>q.field_id==='why')).toMatchObject({draft_answer:'Keep',disposition:'Needs Input'});
  expect(await retrieveOutstandingForms(env.DB,{now:at(100),request})).toEqual([]);
});
it('exhausts network retries and reports stable evidence without retrying again', async () => {
  const fail = async () => { throw Error('private external detail'); };
  for (const minute of [0,15,75]) await retrieveOutstandingForms(env.DB,{now:at(minute),request:fail});
  expect(await form()).toMatchObject({attempt_count:3,retry_state:'Exhausted',next_retry_at:null,error:'Transient transport/HTTP failure'});
  const saved = await form();
  expect(await retrieveOutstandingForms(env.DB,{now:at(1000),request})).toEqual([]);
  expect(await form()).toEqual(saved);
});
it.each([400,401,403,404,410,422])('does not retry terminal HTTP %s', async status => {
  await retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>new Response('',{status})});
  expect(await form()).toMatchObject({attempt_count:1,retry_state:'Review',next_retry_at:null});
  expect(await retrieveOutstandingForms(env.DB,{now:at(100),request})).toEqual([]);
});
it('does not retry malformed evidence', async () => {
  await retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>Response.json({questions:'invalid'})});
  expect(await form()).toMatchObject({retry_state:'Review'});
  expect(await retrieveOutstandingForms(env.DB,{now:at(100),request})).toEqual([]);
});
it('recovers an interrupted attempt and fences its stale writer', async () => {
  let release!: () => void;
  let started!: () => void;
  const ready = new Promise<void>(resolve=>{started=resolve;});
  const gate = new Promise<void>(resolve=>{release=resolve;});
  const old = retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>{started();await gate;return Response.json({questions:[]});}});
  await ready;
  expect(await retrieveOutstandingForms(env.DB,{now:at(1),request})).toEqual([]);
  await retrieveOutstandingForms(env.DB,{now:at(15),request});
  release();
  await old;
  expect(await form()).toMatchObject({status:'Retrieved',field_count:2,attempt_count:2});
  expect((await questions()).results).toHaveLength(2);
});

it('bounds interrupted final attempts and preserves eligibility decisions', async () => {
  await env.DB.prepare("INSERT INTO application_forms(listing_id,status,attempt_count,retry_state,next_retry_at) VALUES (800,'Failed',2,'Pending','2026-12-08T20:00:00.000Z')").run();
  await env.DB.prepare("UPDATE listings SET fit_override='Stretch',notes='Human decision' WHERE id=800").run();
  await env.DB.prepare("INSERT INTO applications(listing_id,status) VALUES (800,'Applied')").run();
  expect(await retrieveOutstandingForms(env.DB,{now:at(0),request})).toEqual([]);
  await env.DB.prepare('DELETE FROM applications WHERE listing_id=800').run();
  await retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>new Response('',{status:503})});
  expect(await form()).toMatchObject({attempt_count:3,retry_state:'Exhausted',next_retry_at:null});
  expect(await env.DB.prepare('SELECT fit_override,notes FROM listings WHERE id=800').first()).toEqual({fit_override:'Stretch',notes:'Human decision'});
});
