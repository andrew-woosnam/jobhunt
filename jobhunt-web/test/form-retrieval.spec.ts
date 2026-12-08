import { describe, expect, it, vi } from 'vitest';
import { retrieveForm } from '../src/form-retrieval';

// Synthetic identities shared with tests/availability.test.js; no candidate data.
const ashbyUrl = 'https://jobs.ashbyhq.com/example/12345678-1234-1234-1234-123456789abc';
const greenhouseUrl = 'https://boards.greenhouse.io/example/jobs/123';
const entry = {
  id: 'question-1', isRequired: true, descriptionHtml: '<p>Choose one</p>',
  field: { title: 'Location', type: 'Select', selectableValues: [
    { id: 'remote', label: 'Remote', extra: 'preserved' },
    { id: 'old', label: 'Old', isArchived: true },
  ] },
};
const ashby = { data: { jobPosting: { applicationForm: { sections: [
  { fieldEntries: [entry, { isHidden: true }, { field: { isDeactivated: true } }] },
  { isHidden: true },
] } } } };
const greenhouse = { questions: [
  { label: 'Resume', required: true, description: '<p>PDF preferred</p>', fields: [
    { name: 'resume', type: 'input_file' }, { name: 'resume_text', type: 'textarea', values: [{ value: 1, label: 'Example' }] },
  ] },
  { label: 'Name', required: false, fields: [{ name: 'name', type: 'input_text' }] },
] };
const json = (value: unknown) => vi.fn(async () => Response.json(value));

describe('application form retrieval', () => {
  it('preserves Ashby metadata, order and option objects while excluding hidden/deactivated/archived content', async () => {
    const request = json(ashby);
    const expected = [{ id: 'question-1', title: 'Location', type: 'Select', required: true,
      description: '<p>Choose one</p>', options: [{ id: 'remote', label: 'Remote', extra: 'preserved' }] }];
    expect(await retrieveForm(ashbyUrl + '/apply?source=test', request)).toEqual(expected);
    expect(await retrieveForm(ashbyUrl, request)).toEqual(expected);
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body as string)).toMatchObject({ operationName: 'ApiJobPosting', variables: {
      o: 'example', j: '12345678-1234-1234-1234-123456789abc',
    } });
  });

  it.each(['boards', 'job-boards'])('preserves Greenhouse composite fields and metadata on %s host', async host => {
    const request = json(greenhouse);
    expect(await retrieveForm(`https://${host}.greenhouse.io/example/jobs/123?source=test`, request)).toEqual([
      { id: 'resume|resume_text', title: 'Resume', type: 'input_file|textarea', required: true,
        description: '<p>PDF preferred</p>', options: [{ value: 1, label: 'Example' }] },
      { id: 'name', title: 'Name', type: 'input_text', required: false, description: '', options: [] },
    ]);
    expect(request).toHaveBeenCalledWith('https://boards-api.greenhouse.io/v1/boards/example/jobs/123?questions=true', { redirect: 'follow' });
  });

  it.each(['https://example.com/jobs/123', 'https://jobs.lever.co/example/123',
    'http://boards.greenhouse.io/example/jobs/123', 'https://boards.greenhouse.io.evil.test/example/jobs/123',
    'https://jobs.ashbyhq.com/example/invalid'])('does not request unsupported URL %s', async url => {
    const request = vi.fn();
    expect(await retrieveForm(url, request)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [ashbyUrl, ashby], [greenhouseUrl, greenhouse],
  ])('does not mutate source fixtures for %s', async (url, payload) => {
    const before = JSON.stringify(payload);
    await retrieveForm(url as string, json(payload));
    expect(JSON.stringify(payload)).toBe(before);
  });

  it.each([
    [ashbyUrl, { data: { jobPosting: null } }],
    [ashbyUrl, { errors: [{ message: 'Synthetic failure' }], ...ashby }],
    [ashbyUrl, { data: { jobPosting: { applicationForm: { sections: [{ fieldEntries: [entry, {}] }] } } } }],
    [ashbyUrl, { data: { jobPosting: { applicationForm: { sections: [{ fieldEntries: [entry, entry] }] } } } }],
    [greenhouseUrl, {}], [greenhouseUrl, { questions: null }],
    [greenhouseUrl, { questions: [greenhouse.questions[0], { label: 'Broken', fields: [] }] }],
    [greenhouseUrl, { questions: [{ ...greenhouse.questions[0], required: 'yes' }] }],
    [greenhouseUrl, { questions: [greenhouse.questions[0], greenhouse.questions[0]] }],
    [greenhouseUrl, null],
  ])('rejects malformed or ambiguous form without returning partial questions (%s)', async (url, payload) => {
    await expect(retrieveForm(url as string, json(payload))).rejects.toThrow();
  });

  it.each([ashbyUrl, greenhouseUrl])('propagates HTTP, invalid JSON and network failures for %s', async url => {
    for (const status of [404, 429, 503]) {
      await expect(retrieveForm(url, async () => new Response('synthetic', { status }))).rejects.toThrow(`HTTP ${status}`);
    }
    await expect(retrieveForm(url, async () => new Response('{invalid'))).rejects.toThrow();
    await expect(retrieveForm(url, async () => { throw new Error('Synthetic network failure'); })).rejects.toThrow('Synthetic network failure');
  });

  it('retains explicit empty forms as successful empty results', async () => {
    expect(await retrieveForm(greenhouseUrl, json({ questions: [] }))).toEqual([]);
    expect(await retrieveForm(ashbyUrl, json({ data: { jobPosting: { applicationForm: { sections: [] } } } }))).toEqual([]);
  });
});
