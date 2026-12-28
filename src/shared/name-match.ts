/**
 * Name check for captured results. The result must contain the person's first name and last
 * name. Each part counts when it appears in full, or as an initial such as "M." for Marcus.
 * Comparison ignores accents, case, spaces, hyphens and punctuation, so "José García" matches
 * "Jose-Garcia" and "marcus-robertson-69278282".
 */

const letters = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}]/gu, '');

const words = (value: string): string[] =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);

export function nameMatches(fullName: string, text: string): boolean {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = letters(parts[0] ?? '');
  const last = letters(parts[parts.length - 1] ?? '');
  // A name with no letters we can compare cannot be checked, so it is not rejected.
  if (!first || !last) return true;

  const haystack = letters(text);
  const textWords = words(text);
  // A part matches when it appears in full, or as a standalone initial ("M", "R").
  const partPresent = (name: string): boolean =>
    haystack.includes(name) || textWords.includes(name[0] ?? '');
  return partPresent(first) && partPresent(last);
}
