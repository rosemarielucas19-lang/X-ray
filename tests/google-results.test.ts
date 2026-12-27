// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { findResultCards, resolveResultHref } from '../src/shared/google-results';

const RESULTS_HTML = `
<div id="search">
  <div class="g" data-hveid="1">
    <a href="https://www.linkedin.com/in/jane-doe/"><h3>Jane Doe - Senior Data Scientist</h3></a>
    <div>PhD in Physics, 6 years of experience in Python. San Francisco Bay Area</div>
    <a href="https://www.linkedin.com/in/jane-doe/?trk=sitelink">Jane's profile again</a>
  </div>
  <div class="g" data-hveid="2">
    <a href="/url?q=https://www.linkedin.com/in/john-smith/&sa=U"><h3>John Smith - Accountant</h3></a>
    <div>CPA license holder.   Chicago,   Illinois</div>
  </div>
  <div class="g" data-hveid="3">
    <a href="https://www.wikipedia.org/wiki/Jane">Wikipedia</a>
    <div>Not a LinkedIn result</div>
  </div>
</div>`;

describe('Google results reader', () => {
  it('finds one card per LinkedIn result with the normalized URL and snippet text', () => {
    document.body.innerHTML = RESULTS_HTML;
    const cards = findResultCards(document);
    expect(cards.map((c) => c.url)).toEqual([
      'https://www.linkedin.com/in/jane-doe/',
      'https://www.linkedin.com/in/john-smith/',
    ]);
    expect(cards[0]?.text).toContain('PhD in Physics');
    expect(cards[1]?.text).toBe('John Smith - Accountant CPA license holder. Chicago, Illinois');
  });

  it('skips results that were already given a button', () => {
    document.body.innerHTML = RESULTS_HTML;
    const first = findResultCards(document)[0];
    if (first) first.anchor.dataset.xrayReady = '1';
    expect(findResultCards(document).map((c) => c.url)).toEqual([
      'https://www.linkedin.com/in/john-smith/',
    ]);
  });

  it('unwraps Google redirect links and leaves direct links alone', () => {
    expect(resolveResultHref('/url?q=https://www.linkedin.com/in/x/&sa=U')).toBe(
      'https://www.linkedin.com/in/x/',
    );
    expect(resolveResultHref('https://www.linkedin.com/in/x/')).toBe(
      'https://www.linkedin.com/in/x/',
    );
  });

  it('caps snippet length so large containers do not flood storage', () => {
    document.body.innerHTML = `<div class="g"><a href="https://www.linkedin.com/in/big/"><h3>x</h3></a><div>${'word '.repeat(500)}</div></div>`;
    expect(findResultCards(document)[0]?.text.length).toBeLessThanOrEqual(1000);
  });
});

describe('collect from the Google page (side panel button)', () => {
  it('collects every organic LinkedIn result once, skipping tiles and tabs', async () => {
    const { collectGoogleProfileLinks } = await import('../src/sidepanel/collect');
    document.body.innerHTML = `
      <div role="tablist"><a href="https://www.linkedin.com/in/tab-link/">All</a></div>
      <div class="g"><a href="https://www.linkedin.com/in/jane-doe/"><h3>Jane Doe - CEO</h3></a><div>PhD Physics</div></div>
      <div class="g"><a href="/url?q=https://www.linkedin.com/in/john-smith/&sa=U"><h3>John Smith</h3></a><div>CPA</div></div>
      <div><a href="https://www.linkedin.com/in/image-tile/"><img alt="x"></a></div>`;
    const results = collectGoogleProfileLinks();
    expect(results.map((r) => r.url)).toEqual([
      'https://www.linkedin.com/in/jane-doe/',
      'https://www.linkedin.com/in/john-smith/',
    ]);
    expect(results[0]?.text).toContain('PhD Physics');
  });
});
