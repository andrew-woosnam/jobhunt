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
  expect(await form()).toMatchObject({attempt_count:0,retry_state:null,next_retry_at:null});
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
it.each(['success','failure'])('recovers an interrupted attempt and fences its stale %s outcome', async outcome => {
  let release!: () => void;
  let started!: () => void;
  const ready = new Promise<void>(resolve=>{started=resolve;});
  const gate = new Promise<void>(resolve=>{release=resolve;});
  const old = retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>{started();await gate;if(outcome==='failure') throw Error('stale');return Response.json({questions:[]});}});
  await ready;
  expect(await retrieveOutstandingForms(env.DB,{now:at(1),request})).toEqual([]);
  await retrieveOutstandingForms(env.DB,{now:at(15),request});
  release();
  expect(await old).toEqual([]);
  expect(await form()).toMatchObject({status:'Retrieved',field_count:2,attempt_count:0});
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

it('accepts imported null optional content without fetching or changing evidence', async () => {
  await env.DB.prepare("INSERT INTO application_questions(listing_id,field_id,position,question,type,required,draft_answer,disposition) VALUES (800,'why',0,'why','input_text',0,'Keep','Needs Input')").run();
  await env.DB.prepare("INSERT INTO application_forms(listing_id,status,field_count,checked_on) VALUES (800,'Retrieved',1,'2026-11-24')").run();
  const before = await form();
  const saved = (await questions()).results;
  expect(await retrieveOutstandingForms(env.DB,{request:async()=>{throw Error('must not fetch');}})).toEqual([]);
  expect(await form()).toEqual(before);
  expect((await questions()).results).toEqual(saved);
});
it.each(['type','required'])('repairs missing %s evidence and clears historical check date', async column => {
  await run();
  await env.DB.prepare(`UPDATE application_questions SET ${column}=NULL WHERE listing_id=800`).run();
  await env.DB.prepare("UPDATE application_forms SET checked_at=NULL,checked_on='2026-11-24',attempt_count=3 WHERE listing_id=800").run();
  expect(await retrieveOutstandingForms(env.DB,{now:at(0),request:async()=>{
    expect(await form()).toMatchObject({checked_on:null,checked_at:'2026-12-08T20:00:00.000Z',attempt_count:1});
    return request();
  }})).toEqual([{listingId:800,status:'Retrieved'}]);
  expect(await form()).toMatchObject({checked_on:null,attempt_count:0});
});
it('starts a fresh retry budget for each subsequent repair cycle', async () => {
  for (let cycle=0;cycle<4;cycle++) {
    if(cycle) await env.DB.prepare('UPDATE application_forms SET field_count=NULL WHERE listing_id=800').run();
    const minute=cycle*100;
    await retrieveOutstandingForms(env.DB,{now:at(minute),request:async()=>new Response('',{status:503})});
    expect(await form()).toMatchObject({attempt_count:1,retry_state:'Pending'});
    expect(await retrieveOutstandingForms(env.DB,{now:at(minute+15),request})).toEqual([{listingId:800,status:'Retrieved'}]);
    expect(await form()).toMatchObject({attempt_count:0,retry_state:null,next_retry_at:null});
  }
});
it.each(['closed_at','closed_on','dismissed_at','dismissed_on','applied','url'])('rechecks %s at claim after selection', async change => {
  await env.DB.prepare("INSERT INTO listings(id,company_id,title,apply_url,assessed_fit) VALUES (801,800,'First','https://boards.greenhouse.io/synthetic/jobs/801','Strong')").run();
  try {
    let calls=0;
    const result=await retrieveOutstandingForms(env.DB,{limit:2,request:async()=>{
      calls++;
      if(change==='applied') await env.DB.prepare("INSERT INTO applications(listing_id,status) VALUES (800,'Applied')").run();
      else if(change==='url') await env.DB.prepare("UPDATE listings SET apply_url='https://example.com/changed' WHERE id=800").run();
      else await env.DB.prepare(`UPDATE listings SET ${change}=? WHERE id=800`).bind(change.endsWith('_on')?'2026-12-08':'2026-12-08T20:00:00Z').run();
      return request();
    }});
    expect(result).toEqual([{listingId:801,status:'Retrieved'}]);
    expect(calls).toBe(1);
    expect(await form()).toBeNull();
  } finally {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM application_questions WHERE listing_id=801'),
      env.DB.prepare('DELETE FROM application_forms WHERE listing_id=801'),
      env.DB.prepare('DELETE FROM listings WHERE id=801'),
    ]);
  }
});

it('does not report an unsupported outcome when its claim has been fenced', async () => {
  await env.DB.prepare("UPDATE listings SET apply_url='https://example.com/unsupported' WHERE id=800").run();
  await env.DB.exec("CREATE TRIGGER synthetic_failure AFTER INSERT ON application_forms WHEN NEW.listing_id=800 BEGIN UPDATE application_forms SET attempt_token='newer' WHERE listing_id=800; END");
  expect(await run()).toEqual([]);
  expect(await form()).toMatchObject({status:'Failed',attempt_token:'newer'});
});
it('preserves imported unknown-cause failures and question evidence for explicit review', async () => {
  await env.DB.prepare("INSERT INTO application_forms(listing_id,status,error,checked_on) VALUES (800,'Failed','Imported failure','2026-11-24')").run();
  await env.DB.prepare("INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer,disposition) VALUES (800,'why',0,'why','Keep','Needs Input')").run();
  const before=await form();
  const saved=(await questions()).results;
  expect(await retrieveOutstandingForms(env.DB,{now:at(1000),request})).toEqual([]);
  expect(await form()).toEqual(before);
  expect((await questions()).results).toEqual(saved);
});
