/** Thin wrappers around chrome.* APIs used by the side panel and the service worker. */

export const ACTIVE_USER_KEY = 'activeUserId';
export const DATA_VERSION_KEY = 'dataVersion';
export const LAST_CAPTURE_KEY = 'lastCapture';

export interface CaptureStatus {
  ok: boolean;
  message: string;
  at: number;
}

export async function getStored<T>(key: string): Promise<T | undefined> {
  const result = await chrome.storage.local.get(key);
  return result[key] as T | undefined;
}

export async function setStored(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export async function getActiveUserId(): Promise<string | undefined> {
  return getStored<string>(ACTIVE_USER_KEY);
}

export async function setActiveUserId(userId: string | undefined): Promise<void> {
  if (userId === undefined) await chrome.storage.local.remove(ACTIVE_USER_KEY);
  else await setStored(ACTIVE_USER_KEY, userId);
  await bumpVersion();
}

/** Writing this key notifies every extension page, so each side panel re-reads IndexedDB. */
export async function bumpVersion(): Promise<void> {
  await setStored(DATA_VERSION_KEY, Date.now());
}

/** Subscribes to data changes from any context. Returns an unsubscribe function. */
export function onDataChanged(callback: () => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
    if (
      area === 'local' &&
      (DATA_VERSION_KEY in changes || LAST_CAPTURE_KEY in changes || ACTIVE_USER_KEY in changes)
    ) {
      callback();
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function recordCapture(ok: boolean, message: string): Promise<void> {
  const status: CaptureStatus = { ok, message, at: Date.now() };
  await setStored(LAST_CAPTURE_KEY, status);
  await bumpVersion();
}

/** Opens a Google search in a normal tab. Called only from an explicit user click. */
export async function openSearchTab(url: string): Promise<void> {
  await chrome.tabs.create({ url, active: true });
}

/** Google OAuth 2.0 token for the Sheets scope, obtained through chrome.identity. */
export function getGoogleToken(interactive = true): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message ?? 'Google sign-in failed'));
      else if (!token) reject(new Error('Google sign-in returned no token'));
      else resolve(token);
    });
  });
}
