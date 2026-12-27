import { useState } from 'react';
import { getDb } from '../extension/db';
import {
  getActiveUserId,
  openSearchTab,
  setActiveUserId,
  bumpVersion,
} from '../extension/chrome-api';
import { loadSettings } from '../extension/settings';
import { captureText, describeCapture } from '../core/capture';
import { createAnalyzer } from '../shared/analyzers';
import { buildGoogleSearchUrl } from '../shared/query';
import {
  completeSearch,
  countProfiles,
  getActiveSearch,
  getNextSearch,
  getProgress,
  skipSearch,
} from '../core/repository';
import { useDataVersion, useQuery, useStoredValue } from './hooks';
import { collectFromActiveTab, type PageResult } from './collect';
import { Message, Section } from './ui';
import type { CaptureStatus } from '../extension/chrome-api';
import { LAST_CAPTURE_KEY } from '../extension/chrome-api';

type Notice = { tone: 'info' | 'ok' | 'error'; text: string };

export function QueuePanel() {
  const version = useDataVersion();
  const db = getDb();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [busy, setBusy] = useState(false);
  const lastCapture = useStoredValue<CaptureStatus>(LAST_CAPTURE_KEY);

  const progress = useQuery(() => getProgress(db), [version]);
  const active = useQuery(async () => getActiveSearch(db, await getActiveUserId()), [version]);
  const captured = useQuery(
    () => (active ? countProfiles(db, active.userId) : Promise.resolve(0)),
    [active?.userId, version],
  );
  const profileUrls = useQuery(
    async () =>
      active
        ? (await db.profiles.where('userId').equals(active.userId).toArray()).map((p) => p.url)
        : [],
    [active?.userId, version],
  );

  async function run(action: () => Promise<void>, failure: string): Promise<void> {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setNotice({
        tone: 'error',
        text: `${failure}: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setBusy(false);
    }
  }

  function openActive(): Promise<void> {
    if (!active) return Promise.resolve();
    return run(async () => {
      await openSearchTab(buildGoogleSearchUrl(active.query));
      await setActiveUserId(active.userId);
      setNotice({
        tone: 'info',
        text: 'Google search opened in a new tab. Copy profile links back here.',
      });
    }, 'Could not open search');
  }

  function copyQuery(): void {
    if (!active) return;
    void navigator.clipboard.writeText(active.query).then(
      () => setNotice({ tone: 'ok', text: 'Query copied.' }),
      () => setNotice({ tone: 'error', text: 'Clipboard write was blocked by the browser.' }),
    );
  }

  function markComplete(): void {
    if (!active) return;
    void run(async () => {
      await completeSearch(db, active.userId);
      const next = await getNextSearch(db, active.userId);
      await setActiveUserId(next?.userId);
      setNotice({ tone: 'ok', text: `Search for ${active.fullName} marked complete.` });
    }, 'Could not mark complete');
  }

  function skipPerson(): void {
    if (!active) return;
    void run(async () => {
      await skipSearch(db, active.userId);
      const next = await getNextSearch(db, active.userId);
      await setActiveUserId(next?.userId);
      setNotice({ tone: 'info', text: `Skipped ${active.fullName}.` });
    }, 'Could not skip');
  }

  function nextSearch(): void {
    if (!active) return;
    void run(async () => {
      const next = await getNextSearch(db, active.userId);
      if (!next) {
        setNotice({ tone: 'info', text: 'No other pending searches.' });
        return;
      }
      await openSearchTab(buildGoogleSearchUrl(next.query));
      await setActiveUserId(next.userId);
      setNotice({ tone: 'info', text: `Opened search for ${next.fullName}.` });
    }, 'Could not open next search');
  }

  function savePaste(): void {
    if (!active || !pasteText.trim()) return;
    void run(async () => {
      const analyzer = createAnalyzer(await loadSettings());
      const summary = await captureText(db, active.userId, pasteText, analyzer, 'paste');
      setPasteText('');
      const invalid = summary.invalid.map((i) => `"${i.raw}" (${i.reason})`);
      setNotice({
        tone: invalid.length ? 'error' : 'ok',
        text:
          describeCapture(summary) + (invalid.length ? `. Rejected: ${invalid.join('; ')}` : ''),
      });
      await bumpVersion();
    }, 'Could not save links');
  }

  function collectPage(): void {
    if (!active) return;
    void run(async () => {
      const results: PageResult[] = await collectFromActiveTab();
      if (results.length === 0) {
        setNotice({
          tone: 'info',
          text: 'No organic LinkedIn profile results found on this page.',
        });
        return;
      }
      const analyzer = createAnalyzer(await loadSettings());
      const text = results.map((r) => `${r.url}\n${r.text}`).join('\n\n');
      const summary = await captureText(db, active.userId, text, analyzer, 'manual');
      setNotice({
        tone: 'ok',
        text: `Collected ${results.length} result(s): ${describeCapture(summary)}.`,
      });
      await bumpVersion();
    }, 'Could not collect from page');
  }

  if (!progress) return <p className="text-xs text-slate-500">Loading…</p>;

  const done = progress.completed + progress.skipped;
  const percent = progress.total === 0 ? 0 : Math.round((done / progress.total) * 100);

  return (
    <>
      <Section title="Progress">
        <div className="flex justify-between text-xs text-slate-600">
          <span>
            {done} of {progress.total} searches handled
          </span>
          <span>{progress.pending} remaining</span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded bg-slate-200"
          role="progressbar"
          aria-valuenow={percent}
        >
          <div className="h-full bg-indigo-600" style={{ width: `${percent}%` }} />
        </div>
        <p className="text-[11px] text-slate-500">
          {progress.completed} completed, {progress.skipped} skipped
        </p>
      </Section>

      {!active ? (
        <Message tone="info">
          {progress.total === 0
            ? 'No people imported yet. Use the Import tab to load a people list.'
            : 'All searches are complete or skipped.'}
        </Message>
      ) : (
        <Section title="Current person">
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-slate-900">{active.fullName}</p>
            <p className="text-xs text-slate-500">
              User ID {active.userId}
              {active.country ? ` · ${active.country}` : ''}
            </p>
          </div>
          <div>
            <span className="label">Generated query</span>
            <code className="block break-all rounded bg-slate-100 p-2 text-xs text-slate-800">
              {active.query}
            </code>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-primary" disabled={busy} onClick={openActive}>
              Open Search
            </button>
            <button type="button" className="btn-secondary" onClick={copyQuery}>
              Copy Query
            </button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={markComplete}>
              Mark Search Complete
            </button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={nextSearch}>
              Next Search
            </button>
            <button
              type="button"
              className="btn-danger col-span-2"
              disabled={busy}
              onClick={skipPerson}
            >
              Skip Person
            </button>
          </div>
        </Section>
      )}

      {active && (
        <Section title="Paste profile links or snippets">
          <p className="text-[11px] text-slate-500">
            Paste one or more LinkedIn profile URLs, one per line. Separate entries with a blank
            line to attach a snippet of text to the profile URL in its block. Links are checked and
            duplicates are skipped.
          </p>
          <textarea
            className="input h-28 font-mono text-xs"
            placeholder={
              'https://www.linkedin.com/in/example-name/\n\nJane Doe, Senior Data Scientist, PhD Physics\nhttps://linkedin.com/in/jane-doe'
            }
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <button
            type="button"
            className="btn-primary w-full"
            disabled={busy || !pasteText.trim()}
            onClick={savePaste}
          >
            Save Links and Analyze
          </button>
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Captured profiles for this person: <strong>{captured ?? 0}</strong>
            </span>
          </div>
          {profileUrls && profileUrls.length > 0 && (
            <ul className="max-h-24 space-y-0.5 overflow-y-auto text-[11px] text-slate-600">
              {profileUrls.map((url) => (
                <li key={url} className="truncate">
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-700 hover:underline"
                  >
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {active && (
        <Section title="Collect from this Google page">
          <p className="text-[11px] text-slate-500">
            Reads the LinkedIn profile results on the Google search page in the active tab, once,
            when you click. It does not visit other pages or result pages.
          </p>
          <button
            type="button"
            className="btn-secondary w-full"
            disabled={busy}
            onClick={collectPage}
          >
            Collect LinkedIn Results From This Page
          </button>
        </Section>
      )}

      {notice && <Message tone={notice.tone}>{notice.text}</Message>}
      {lastCapture && (
        <Message tone={lastCapture.ok ? 'info' : 'error'}>
          Right-click capture: {lastCapture.message}
        </Message>
      )}
    </>
  );
}
