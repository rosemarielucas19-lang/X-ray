/**
 * MV3 service worker. Handles three ways of saving captured text:
 *  - the "Save LinkedIn Profile" context-menu item (a link),
 *  - the "Save selected text" context-menu item,
 *  - "Save to finder" buttons on Google results pages (messages from the content script).
 * The side panel handles everything the user drives directly.
 */
import { captureText, describeCapture } from '../core/capture';
import { getActiveSearch } from '../core/repository';
import { createAnalyzer } from '../shared/analyzers';
import { getActiveUserId, recordCapture } from '../extension/chrome-api';
import { getDb } from '../extension/db';
import { loadSettings } from '../extension/settings';

const MENU_PROFILE = 'save-linkedin-profile';
const MENU_EVIDENCE = 'save-linkedin-evidence';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_PROFILE,
      title: 'Save LinkedIn Profile',
      contexts: ['link'],
    });
    chrome.contextMenus.create({
      id: MENU_EVIDENCE,
      title: 'Save selected text as X-ray evidence',
      contexts: ['selection'],
    });
  });
});

if (chrome.sidePanel) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
}

chrome.contextMenus.onClicked.addListener((info) => {
  handleContextMenu(info).catch((error: unknown) =>
    recordCapture(false, error instanceof Error ? error.message : String(error)),
  );
});

interface SaveResultMessage {
  type: 'save-result';
  url: string;
  text: string;
}

function isSaveResult(message: unknown): message is SaveResultMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as { type?: unknown }).type === 'save-result' &&
    typeof (message as { url?: unknown }).url === 'string' &&
    typeof (message as { text?: unknown }).text === 'string'
  );
}

// Replies to "Save to finder" clicks on Google results pages.
chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isSaveResult(message)) return false;
  // The URL goes on its own line; the snippet follows it, so captureText treats the rest as evidence.
  const text = `${message.url}\n${message.text}`;
  saveCaptured(text, 'manual')
    .then((result) => sendResponse(result))
    .catch((error: unknown) =>
      sendResponse({ ok: false, message: error instanceof Error ? error.message : String(error) }),
    );
  return true; // keep the channel open for the async reply
});

/** Saves text for the active person, runs analysis, and records the outcome for the side panel. */
async function saveCaptured(
  text: string,
  source: 'context-menu' | 'manual',
): Promise<{ ok: boolean; message: string }> {
  const stored = await getActiveUserId();
  const active = await getActiveSearch(getDb(), stored);
  if (!active) {
    const message = 'No pending search. Import a people list first.';
    await recordCapture(false, message);
    return { ok: false, message };
  }
  const analyzer = createAnalyzer(await loadSettings());
  const summary = await captureText(getDb(), active.userId, text, analyzer, source);
  const invalid = summary.invalid[0];
  const message = invalid ? `Not saved: ${invalid.reason}.` : `${describeCapture(summary)}.`;
  const ok = summary.invalid.length === 0;
  await recordCapture(ok, message);
  return { ok, message };
}

async function handleContextMenu(info: chrome.contextMenus.OnClickData): Promise<void> {
  if (info.menuItemId === MENU_PROFILE) {
    const link = info.linkUrl ?? '';
    if (!link) {
      await recordCapture(
        false,
        'That menu item needs a link. Right-click a LinkedIn profile link.',
      );
      return;
    }
    await saveCaptured(link, 'context-menu');
  } else if (info.menuItemId === MENU_EVIDENCE) {
    const selected = (info.selectionText ?? '').trim();
    if (!selected) {
      await recordCapture(false, 'No text was selected.');
      return;
    }
    await saveCaptured(selected, 'context-menu');
  }
}
