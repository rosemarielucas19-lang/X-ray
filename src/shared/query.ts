/**
 * Builds Google X-ray queries locally. Nothing here contacts Google; the query is only
 * used to create a URL that the user opens in a normal tab.
 */

function clean(term: string): string {
  return term.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
}

export function buildXrayQuery(input: { fullName: string; country?: string }): string {
  const parts = ['site:linkedin.com/in/', `"${clean(input.fullName)}"`];
  const country = input.country ? clean(input.country) : '';
  if (country) parts.push(`"${country}"`);
  return parts.join(' ');
}

export function buildGoogleSearchUrl(query: string): string {
  return 'https://www.google.com/search?q=' + encodeURIComponent(query);
}
