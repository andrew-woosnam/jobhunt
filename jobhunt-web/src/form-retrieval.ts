/** Retrieval only; callers own persistence, scheduling and retries. */
export interface FormQuestion {
  id: string;
  title: string;
  type: string;
  required: boolean;
  description: string;
  options: Record<string, unknown>[];
}

export class FormHttpError extends Error {
  constructor(public readonly status: number) { super(`HTTP ${status}`); }
}

type FetchForm = (url: string, init?: RequestInit) => Promise<Response>;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Malformed application form');
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Malformed application form');
  return value;
}
function string(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Malformed application form');
  return value;
}
function required(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('Malformed application form');
  return value;
}
function description(value: unknown): string {
  return value == null || value === '' ? '' : string(value);
}
function options(value: unknown): Record<string, unknown>[] {
  return value == null ? [] : array(value).map(object);
}

// Ashby returns field as a JSON scalar, as in the legacy selection set.
const ashbyQuery = `query ApiJobPosting($o: String!, $j: String!) {
  jobPosting(organizationHostedJobsPageName: $o, jobPostingId: $j) {
    id title applicationForm { id sections {
      title descriptionHtml isHidden
      fieldEntries { id field isRequired descriptionHtml isHidden }
    } }
  }
}`;

/** Unsupported URLs return null; HTTP, network, JSON and schema failures reject. */
export async function retrieveForm(url: string, request: FetchForm = fetch): Promise<FormQuestion[] | null> {
  const ashby = url.match(/^https:\/\/jobs\.ashbyhq\.com\/([^/?#]+)\/([a-f0-9-]{36})(?:[/?#]|$)/i);
  const greenhouse = url.match(/^https:\/\/(?:job-boards|boards)\.greenhouse\.io\/([^/?#]+)\/jobs\/(\d+)(?:[/?#]|$)/i);
  if (!ashby && !greenhouse) return null;
  const response = ashby
    ? await request('https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
      body: JSON.stringify({ operationName: 'ApiJobPosting', variables: { o: ashby[1], j: ashby[2] }, query: ashbyQuery }),
    })
    : await request(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(greenhouse![1])}/jobs/${greenhouse![2]}?questions=true`, { redirect: 'follow' });
  if (!response.ok) throw new FormHttpError(response.status);
  const payload = object(await response.json());
  let questions: FormQuestion[];
  if (ashby) {
    if (payload.errors != null && array(payload.errors).length) throw new Error('Ashby GraphQL error');
    const form = object(object(object(payload.data).jobPosting).applicationForm);
    questions = array(form.sections).map(object).filter(s => !s.isHidden)
      .flatMap(s => array(s.fieldEntries)).map(object).filter(e => !e.isHidden)
      .filter(e => !object(e.field).isDeactivated)
      .map(e => {
        const field = object(e.field);
        return {
          id: string(e.id), title: string(field.title), type: string(field.type),
          required: required(e.isRequired), description: description(e.descriptionHtml),
          options: options(field.selectableValues).filter(v => !v.isArchived),
        };
      });
  } else {
    questions = array(payload.questions).map(object).map(q => {
      const fields = array(q.fields).map(object);
      if (!fields.length) throw new Error('Malformed application form');
      return {
        id: fields.map(f => string(f.name)).join('|'), title: string(q.label),
        type: fields.map(f => string(f.type)).join('|'), required: required(q.required),
        description: description(q.description), options: fields.flatMap(f => options(f.values)),
      };
    });
  }
  if (questions.some(q => !q.id) || new Set(questions.map(q => q.id)).size !== questions.length) {
    throw new Error('Invalid or duplicate application question identity');
  }
  return questions;
}
