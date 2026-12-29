import { useState } from 'react';
import { getDb } from '../extension/db';
import { getGoogleToken, bumpVersion } from '../extension/chrome-api';
import { importJobs, importPeople, removePerson } from '../core/repository';
import {
  parseDelimitedText,
  parseJobs,
  parsePeople,
  parseWorkbook,
  rowsFromMatrix,
  type Row,
  type RowError,
} from '../shared/importers';
import { PersonInputSchema } from '../shared/schemas';
import { readSheetValues, buildRange } from '../shared/sheets';
import { loadSettings } from '../extension/settings';
import { useDataVersion, useQuery } from './hooks';
import { Message, Section } from './ui';

type Notice = { tone: 'info' | 'ok' | 'error'; text: string };

function errorSummary(errors: RowError[]): string {
  if (errors.length === 0) return '';
  const shown = errors.slice(0, 5).map((e) => `row ${e.row}: ${e.message}`);
  return ` ${errors.length} row(s) skipped: ${shown.join('; ')}${errors.length > 5 ? '…' : ''}`;
}

async function readRowsFromFile(file: File): Promise<Row[]> {
  if (/\.(xlsx|xls)$/i.test(file.name)) return parseWorkbook(await file.arrayBuffer());
  return parseDelimitedText(await file.text());
}

const EMPTY_SINGLE = { fullName: '', userId: '', age: '', issueUrl: '' };

export function ImportPanel() {
  const db = getDb();
  const version = useDataVersion();
  const people = useQuery(() => db.people.orderBy('order').toArray(), [version]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState('');
  const [single, setSingle] = useState(EMPTY_SINGLE);
  const [sheetId, setSheetId] = useState('');
  const [sheetName, setSheetName] = useState('Sheet1');

  async function guarded(action: () => Promise<void>, failure: string): Promise<void> {
    setBusy(true);
    try {
      await action();
      await bumpVersion();
    } catch (error) {
      setNotice({
        tone: 'error',
        text: `${failure}: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function importPeopleRows(rows: Row[]): Promise<void> {
    const parsed = parsePeople(rows);
    const result = await importPeople(db, parsed.items);
    setNotice({
      tone: parsed.errors.length ? 'error' : 'ok',
      text:
        `Added ${result.added} people, skipped ${result.skippedDuplicates} already imported.` +
        errorSummary(parsed.errors),
    });
  }

  function onPeopleFile(file: File | undefined): void {
    if (!file) return;
    void guarded(async () => importPeopleRows(await readRowsFromFile(file)), 'Could not read file');
  }

  function onPeoplePaste(): void {
    if (!pasted.trim()) return;
    void guarded(async () => {
      await importPeopleRows(parseDelimitedText(pasted));
      setPasted('');
    }, 'Could not parse pasted data');
  }

  function onSingle(): void {
    const parsed = PersonInputSchema.safeParse({
      fullName: single.fullName,
      userId: single.userId,
      issueUrl: single.issueUrl || undefined,
      age: single.age === '' ? undefined : Number(single.age),
    });
    if (!parsed.success) {
      setNotice({ tone: 'error', text: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }
    void guarded(async () => {
      const result = await importPeople(db, [parsed.data]);
      setNotice({
        tone: result.added ? 'ok' : 'error',
        text: result.added
          ? `Added ${parsed.data.fullName}.`
          : `User ID ${parsed.data.userId} is already imported.`,
      });
      if (result.added) setSingle(EMPTY_SINGLE);
    }, 'Could not add person');
  }

  function onGoogleSheetPeople(): void {
    if (!sheetId.trim()) return;
    void guarded(async () => {
      const settings = await loadSettings();
      const ctx = {
        getToken: () => getGoogleToken(true),
        fetchImpl: (u: string, i?: RequestInit) => fetch(u, i),
      };
      const range = buildRange(sheetName.trim() || settings.sheetName);
      const matrix = await readSheetValues(ctx, sheetId.trim(), range);
      await importPeopleRows(rowsFromMatrix(matrix));
    }, 'Could not read Google Sheet');
  }

  function onJobFile(file: File | undefined): void {
    if (!file) return;
    void guarded(async () => {
      const parsed = parseJobs(await readRowsFromFile(file));
      const result = await importJobs(db, parsed.items);
      setNotice({
        tone: parsed.errors.length ? 'error' : 'ok',
        text:
          `Jobs: ${result.added} added, ${result.updated} updated.` + errorSummary(parsed.errors),
      });
    }, 'Could not read jobs file');
  }

  function onRemovePerson(userId: string, name: string): void {
    if (!window.confirm(`Remove ${name} (${userId}) and all their captured results?`)) return;
    void guarded(async () => {
      await removePerson(db, userId);
      setNotice({ tone: 'ok', text: `Removed ${name}.` });
    }, 'Could not remove person');
  }

  return (
    <>
      <Section title={`People (${people?.length ?? 0})`}>
        {people && people.length === 0 && (
          <p className="text-[11px] text-slate-500">No people yet. Import a file below.</p>
        )}
        {people && people.length > 0 && (
          <div className="max-h-48 overflow-y-auto">
            <table className="w-full text-left text-[11px]">
              <tbody>
                {people.map((person) => (
                  <tr key={person.userId} className="border-t border-slate-100">
                    <td className="py-1 pr-2">{person.fullName}</td>
                    <td className="pr-2 text-slate-500">{person.userId}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="text-red-600 hover:underline disabled:opacity-50"
                        disabled={busy}
                        onClick={() => onRemovePerson(person.userId, person.fullName)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="People list">
        <p className="text-[11px] text-slate-500">
          Columns: <code>Full Name, User ID</code> (required), <code>Issue URL, Country, Age</code>{' '}
          (Country is not used; every search is United States) (optional). CSV, TSV, XLSX and Google
          Sheets are supported.
        </p>
        <label className="label" htmlFor="people-file">
          Upload CSV / XLSX / TSV
        </label>
        <input
          id="people-file"
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls"
          disabled={busy}
          className="text-xs"
          onChange={(e) => onPeopleFile(e.target.files?.[0])}
        />
        <label className="label" htmlFor="people-paste">
          Or paste tab-separated rows (with a header)
        </label>
        <textarea
          id="people-paste"
          className="input h-20 font-mono text-xs"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder={'Full Name\tUser ID\tCountry\nJohn Smith\t1001\tUnited States'}
        />
        <button
          type="button"
          className="btn-secondary w-full"
          disabled={busy || !pasted.trim()}
          onClick={onPeoplePaste}
        >
          Import Pasted Rows
        </button>
      </Section>

      <Section title="Individual entry">
        <div className="grid grid-cols-2 gap-2">
          <input
            className="input"
            placeholder="Full Name *"
            value={single.fullName}
            onChange={(e) => setSingle({ ...single, fullName: e.target.value })}
          />
          <input
            className="input"
            placeholder="User ID *"
            value={single.userId}
            onChange={(e) => setSingle({ ...single, userId: e.target.value })}
          />
          <input
            className="input"
            placeholder="Age"
            inputMode="numeric"
            value={single.age}
            onChange={(e) => setSingle({ ...single, age: e.target.value })}
          />
          <input
            className="input col-span-2"
            placeholder="Issue URL"
            value={single.issueUrl}
            onChange={(e) => setSingle({ ...single, issueUrl: e.target.value })}
          />
        </div>
        <button type="button" className="btn-secondary w-full" disabled={busy} onClick={onSingle}>
          Add Person
        </button>
      </Section>

      <Section title="Google Sheets">
        <p className="text-[11px] text-slate-500">
          Reads a sheet your Google account can access (OAuth, Sheets scope). The first row must be
          the header.
        </p>
        <input
          className="input"
          placeholder="Spreadsheet ID"
          value={sheetId}
          onChange={(e) => setSheetId(e.target.value)}
        />
        <input
          className="input"
          placeholder="Sheet name"
          value={sheetName}
          onChange={(e) => setSheetName(e.target.value)}
        />
        <button
          type="button"
          className="btn-secondary w-full"
          disabled={busy || !sheetId.trim()}
          onClick={onGoogleSheetPeople}
        >
          Import From Google Sheets
        </button>
      </Section>

      <Section title="AfterQuery jobs">
        <p className="text-[11px] text-slate-500">
          Columns: <code>Description</code> (required), <code>Job ID</code>, <code>Job Title</code>,{' '}
          <code>Issue URL</code>. Re-importing a job with the same Job ID updates it.
        </p>
        <input
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls"
          disabled={busy}
          className="text-xs"
          onChange={(e) => onJobFile(e.target.files?.[0])}
        />
      </Section>

      {notice && <Message tone={notice.tone}>{notice.text}</Message>}
      {busy && <Message tone="info">Working…</Message>}
    </>
  );
}
