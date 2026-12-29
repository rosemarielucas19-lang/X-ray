import { useState } from 'react';
import { getDb } from '../extension/db';
import { getGoogleToken, bumpVersion } from '../extension/chrome-api';
import { loadSettings } from '../extension/settings';
import {
  analyzePerson,
  clearResults,
  listMatches,
  listUnexportedMatches,
  markExported,
} from '../core/repository';
import { createAnalyzer } from '../shared/analyzers';
import { toCsv, toExportRows, toXlsx } from '../shared/export';
import { appendResults } from '../shared/sheets';
import { useDataVersion, useQuery } from './hooks';
import { Message, Section } from './ui';

type Notice = { tone: 'info' | 'ok' | 'error'; text: string };

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ResultsPanel() {
  const version = useDataVersion();
  const db = getDb();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const matches = useQuery(() => listMatches(db), [version]);

  async function guarded(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
      await bumpVersion();
    }
  }

  function reanalyzeAll(): void {
    void guarded(async () => {
      const analyzer = createAnalyzer(await loadSettings());
      const people = await db.people.toArray();
      let added = 0;
      const errors: string[] = [];
      for (const person of people) {
        const summary = await analyzePerson(db, person.userId, analyzer);
        added += summary.matchesAdded;
        errors.push(...summary.errors);
      }
      setNotice({
        tone: errors.length ? 'error' : 'ok',
        text:
          `Analysis complete. ${added} new match(es).` +
          (errors.length ? ` ${errors.length} error(s), first: ${errors[0]}` : ''),
      });
    });
  }

  function clearAll(): void {
    if (!window.confirm('Clear all captured results and matches? People and jobs are kept.'))
      return;
    void guarded(async () => {
      await clearResults(db);
      setNotice({ tone: 'ok', text: 'All results cleared. Every person is pending again.' });
    });
  }

  function exportCsv(): void {
    if (!matches) return;
    download(
      'afterquery-xray-matches.csv',
      new Blob([toCsv(matches)], { type: 'text/csv;charset=utf-8' }),
    );
  }

  function exportXlsx(): void {
    if (!matches) return;
    download(
      'afterquery-xray-matches.xlsx',
      new Blob([toXlsx(matches)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
  }

  function exportSheets(): void {
    void guarded(async () => {
      const settings = await loadSettings();
      if (!settings.spreadsheetId) throw new Error('Set a Spreadsheet ID in Settings first.');
      const pending = await listUnexportedMatches(db);
      if (pending.length === 0) {
        setNotice({
          tone: 'info',
          text: 'Nothing new to export. Every match is already in the sheet.',
        });
        return;
      }
      const ctx = {
        getToken: () => getGoogleToken(true),
        fetchImpl: (u: string, i?: RequestInit) => fetch(u, i),
      };
      const result = await appendResults(
        ctx,
        settings.spreadsheetId,
        settings.sheetName,
        toExportRows(pending),
      );
      await markExported(
        db,
        pending.map((m) => m.key),
      );
      setNotice({
        tone: 'ok',
        text: `Appended ${result.updatedRows} row(s) to Google Sheets${result.headerWritten ? ' (with header)' : ''}.`,
      });
    });
  }

  const count = matches?.length ?? 0;
  const peopleCount = new Set(matches?.map((m) => m.userId)).size;
  const top = [...(matches ?? [])].sort((a, b) => b.score - a.score).slice(0, 200);
  // Number each LinkedIn profile of the same person (#1, #2, ...) so look-alike names can be told apart.
  const urlsByUser = new Map<string, Set<string>>();
  for (const m of matches ?? []) {
    const set = urlsByUser.get(m.userId) ?? new Set<string>();
    set.add(m.linkedinUrl);
    urlsByUser.set(m.userId, set);
  }
  const profileNumber = (userId: string, url: string): number =>
    [...(urlsByUser.get(userId) ?? [])].sort().indexOf(url) + 1;

  return (
    <>
      <Section title="Matches">
        <p className="text-xs text-slate-600">
          {count} profile-job match(es) across {peopleCount} person(s). Export columns: Full Name,
          User ID, LinkedIn URL, Job ID, Job Title, Match Score.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || count === 0}
            onClick={exportCsv}
          >
            Download CSV
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || count === 0}
            onClick={exportXlsx}
          >
            Download Excel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || count === 0}
            onClick={exportSheets}
          >
            Append New to Sheets
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={reanalyzeAll}>
            Re-run Analysis
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={clearAll}>
            Clear All Results
          </button>
        </div>
      </Section>

      <Section title="Top matches">
        {top.length === 0 ? (
          <p className="text-xs text-slate-500">
            No matches yet. Captured profiles are analyzed automatically.
          </p>
        ) : (
          <table className="w-full text-left text-[11px]">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1">Name</th>
                <th>Job</th>
                <th className="text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {top.map((m) => (
                <tr key={m.key} className="border-t border-slate-100 align-top">
                  <td className="py-1 pr-2">
                    <a
                      href={m.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-700 hover:underline"
                    >
                      {m.fullName}
                    </a>
                    <span className="ml-1 rounded bg-slate-200 px-1 text-[9px] text-slate-600">
                      #{profileNumber(m.userId, m.linkedinUrl)}
                    </span>
                    <div className="truncate text-[10px] text-slate-400" title={m.linkedinUrl}>
                      {m.linkedinUrl.replace(/^.*\/in\//, '').replace(/\/$/, '')}
                    </div>
                    <div className="text-[10px] text-slate-500">{m.userId}</div>
                  </td>
                  <td className="pr-2">{m.jobTitle}</td>
                  <td className="text-right font-semibold">{m.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {notice && <Message tone={notice.tone}>{notice.text}</Message>}
      {busy && <Message tone="info">Working…</Message>}
    </>
  );
}
