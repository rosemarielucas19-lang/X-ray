/**
 * MV3 service worker. Owns the "Save LinkedIn Profile" context-menu action and the
 * "save selected text" action. The side panel owns everything the user drives directly.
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

async function resolveActiveUserId(): Promise<string | undefined> {
  const stored = await getActiveUserId();
  const active = await getActiveSearch(getDb(), stored);
  return active?.userId;
}

async function handleContextMenu(info: chrome.contextMenus.OnClickData): Promise<void> {
  const userId = await resolveActiveUserId();
  if (!userId) {
    await recordCapture(false, 'No pending search. Import a people list first.');
    return;
  }

  let text: string;
  if (info.menuItemId === MENU_PROFILE) {
    text = info.linkUrl ?? '';
    if (!text) {
      await recordCapture(
        false,
        'That menu item needs a link. Right-click a LinkedIn profile link.',
      );
      return;
    }
  } else if (info.menuItemId === MENU_EVIDENCE) {
    text = (info.selectionText ?? '').trim();
    if (!text) {
      await recordCapture(false, 'No text was selected.');
      return;
    }
  } else {
    return;
  }

  const analyzer = createAnalyzer(await loadSettings());
  const summary = await captureText(getDb(), userId, text, analyzer, 'context-menu');
  const invalid = summary.invalid[0];
  const message = invalid ? `Not saved: ${invalid.reason}.` : `${describeCapture(summary)}.`;
  await recordCapture(summary.invalid.length === 0, message);
}
