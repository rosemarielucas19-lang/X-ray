/**
 * Content script for Google search pages. Adds a "Save to finder" button after each
 * LinkedIn profile result. Clicking a button sends only that result's link and snippet
 * to the service worker. It never reads or saves results on its own.
 *
 * This file must not import modules shared with the service worker: content scripts are
 * classic scripts, so the bundle has to be a single self-contained file.
 */
import { findResultCards } from '../shared/google-results';

const BUTTON_CLASS = 'xray-save-button';

function createButton(url: string, text: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = BUTTON_CLASS;
  button.textContent = 'Save to finder';
  button.style.cssText =
    'margin-left:8px;padding:2px 8px;font:12px system-ui,sans-serif;border:1px solid #4f46e5;' +
    'border-radius:4px;background:#4f46e5;color:#fff;cursor:pointer;';

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    button.disabled = true;
    button.textContent = 'Saving…';
    chrome.runtime.sendMessage({ type: 'save-result', url, text }, (response: unknown) => {
      const result = response as { ok?: boolean; message?: string } | undefined;
      if (chrome.runtime.lastError || !result) {
        button.textContent = 'Not saved';
        button.title = chrome.runtime.lastError?.message ?? 'No response from extension';
        button.disabled = false;
        return;
      }
      button.textContent = result.ok ? 'Saved ✓' : 'Not saved';
      button.title = result.message ?? '';
      button.disabled = result.ok === true;
    });
  });
  return button;
}

export function attachButtons(doc: Document): number {
  let added = 0;
  for (const card of findResultCards(doc)) {
    card.anchor.dataset.xrayReady = '1';
    card.anchor.insertAdjacentElement('afterend', createButton(card.url, card.text));
    added++;
  }
  return added;
}

attachButtons(document);

// Google loads more results as you scroll or change tabs; attach buttons to new ones too.
let scheduled = false;
new MutationObserver(() => {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    attachButtons(document);
  }, 300);
}).observe(document.body, { childList: true, subtree: true });
