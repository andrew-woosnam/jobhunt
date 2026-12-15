// Increment when screenTitle changes.
export const SCREENING_VERSION = 1;

export type TitleScreening =
  | { decision: 'retain'; reason: null }
  | { decision: 'exclude'; reason: 'early_career' | 'management' | 'sales' | 'sales_engineering' };

const earlyCareer = /\b(?:jr|junior|entry[ -]level|new[ -]?grad(?:uate)?|graduate|grad|intern(?:ship)?)\b/;
const conflictingLevel = /\b(?:sr|senior|staff|principal|lead|ii|iii|2|3|mid|intermediate)\b/;
const management = /\b(?:manager|director|[ase]?vp|vice president|head of)\b/;
const sales = /\b(?:account executive|(?:sales|business|account) development representative)\b/;
const salesEngineering = /\b(?:pre[ -]?sales|sales (?:systems? )?engineer)\b/;

export function screenTitle(title: string | null | undefined): TitleScreening {
  const text = (title ?? '').normalize('NFKC').toLowerCase().replace(/[–—]/g, '-').trim().replace(/\s+/g, ' ');

  // Level labels can trail the role. Conflicting levels leave seniority open for review.
  if (earlyCareer.test(text) && !conflictingLevel.test(text)) {
    return { decision: 'exclude', reason: 'early_career' };
  }

  // Only the leading role counts for occupations. A suffix can name a product or team.
  const role = text.split(/,| - | \(| \||;/, 1)[0];
  if (management.test(role)) return { decision: 'exclude', reason: 'management' };
  if (sales.test(role)) return { decision: 'exclude', reason: 'sales' };
  if (salesEngineering.test(role)) return { decision: 'exclude', reason: 'sales_engineering' };
  return { decision: 'retain', reason: null };
}
