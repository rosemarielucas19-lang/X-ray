/**
 * Reads LinkedIn profile links from a Google results page, one result at a time.
 * Only the result the user clicks is read; nothing here fetches Google or pages through results.
 */

export interface ResultCard {
  anchor: HTMLAnchorElement;
  /** Absolute LinkedIn profile URL (Google redirect links are unwrapped). */
  url: string;
  /** Visible text of the result, without whitespace runs; used as the snippet. */
  text: string;
}

const PROFILE_LINK = 'a[href*="linkedin.com/in/"]';
const RESULT_CONTAINER = 'div.g, div[data-hveid], div[jscontroller]';
const MAX_TEXT = 1000;
const NON_RESULT_AREA = '[role="tablist"], [role="navigation"], header';

/** Google wraps some links as /url?q=<target>. Unwrap them so the real LinkedIn URL is used. */
export function resolveResultHref(href: string): string {
  if (href.includes('/url?')) {
    const target = new URL(href, 'https://www.google.com').searchParams.get('q');
    if (target) return target;
  }
  return href;
}

export function findResultCards(doc: Document): ResultCard[] {
  const cards: ResultCard[] = [];
  const seen = new Set<Element>();
  for (const anchor of Array.from(doc.querySelectorAll<HTMLAnchorElement>(PROFILE_LINK))) {
    const container = anchor.closest(RESULT_CONTAINER) ?? anchor.parentElement;
    if (!container || seen.has(container)) continue;
    // Organic results have a title heading and are not inside tabs, filters or navigation.
    if (!container.querySelector('h3') || container.closest(NON_RESULT_AREA)) continue;
    // One button per result: skip a result that already has one, even via another of its links.
    if (container.querySelector('a[data-xray-ready="1"]')) continue;
    seen.add(container);

    const url = resolveResultHref(anchor.getAttribute('href') ?? '');
    if (!url.includes('linkedin.com/in/')) continue;
    const text = (container.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
    cards.push({ anchor, url, text });
  }
  return cards;
}
