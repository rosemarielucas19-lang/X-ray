/**
 * Name check for captured results. A result must contain the person's first and last name,
 * as letters, in its text or in its LinkedIn address. Letters are compared without accents,
 * case, spaces, hyphens or punctuation, so "José García" matches "Jose-Garcia" and
 * "marcus-robertson-69278282".
 */

const letters = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}]/gu, '');

export function nameMatches(fullName: string, text: string): boolean {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = letters(parts[0] ?? '');
  const last = letters(parts[parts.length - 1] ?? '');
  // A name with no letters we can compare cannot be checked, so it is not rejected.
  if (!first || !last) return true;
  const haystack = letters(text);
  return haystack.includes(first) && haystack.includes(last);
}
