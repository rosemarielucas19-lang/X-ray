/**
 * Builds Google X-ray queries locally. Nothing here contacts Google; the query is only
 * used to create a URL that the user opens in a normal tab.
 */

function clean(term: string): string {
  return term.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
}

/** Every person in the people list is in the United States, so the query always includes it. */
export const SEARCH_COUNTRY = 'United States';

export function buildXrayQuery(input: { fullName: string }): string {
  return ['site:linkedin.com/in/', `"${clean(input.fullName)}"`, `"${SEARCH_COUNTRY}"`].join(' ');
}

export function buildGoogleSearchUrl(query: string): string {
  return 'https://www.google.com/search?q=' + encodeURIComponent(query);
}
