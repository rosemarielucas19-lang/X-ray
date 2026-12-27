/**
 * Collects LinkedIn profile results from the Google search page in the active tab.
 * Runs only when the user clicks "Collect from this page". Nothing is fetched from Google
 * directly and no other pages are visited.
 */

export interface PageResult {
  /** Link as found on the page (Google redirect links are unwrapped). */
  url: string;
  /** The result's visible text, used as the snippet. */
  text: string;
}

const GOOGLE_SEARCH = /^https:\/\/www\.google\.(com|co\.uk|ca|com\.au)\/search[?/]/;

/**
 * Runs inside the Google page via chrome.scripting.executeScript. It must stay self-contained:
 * it cannot reference anything outside its own body.
 */
export function collectGoogleProfileLinks(): PageResult[] {
  const RESULT_CONTAINER = 'div.g, div[data-hveid], div[jscontroller]';
  const NON_RESULT_AREA = '[role="tablist"], [role="navigation"], header';
  const results: PageResult[] = [];
  const seenContainers = new Set<Element>();
  const seenUrls = new Set<string>();

  for (const anchor of Array.from(
    document.querySelectorAll<HTMLAnchorElement>('a[href*="linkedin.com/in/"]'),
  )) {
    const container = anchor.closest(RESULT_CONTAINER) ?? anchor.parentElement;
    if (!container || seenContainers.has(container)) continue;
    // Organic results have a title heading; tabs, filters and tiles do not.
    if (!container.querySelector('h3') || container.closest(NON_RESULT_AREA)) continue;
    seenContainers.add(container);

    let href = anchor.getAttribute('href') ?? '';
    if (href.includes('/url?')) {
      const target = new URL(href, 'https://www.google.com').searchParams.get('q');
      if (target) href = target;
    }
    if (!href.includes('linkedin.com/in/') || seenUrls.has(href)) continue;
    seenUrls.add(href);

    const text = (container.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    results.push({ url: href, text });
  }
  return results;
}

/** Runs the collector in the active tab, if it is a Google search results page. */
export async function collectFromActiveTab(): Promise<PageResult[]> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !GOOGLE_SEARCH.test(tab.url)) {
    throw new Error('Open a Google search results page in the active tab first.');
  }
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: collectGoogleProfileLinks,
  });
  return (injection?.result as PageResult[] | undefined) ?? [];
}
