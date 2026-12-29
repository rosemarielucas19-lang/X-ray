import { useState } from 'react';
import { getDb } from '../extension/db';
import { bumpVersion } from '../extension/chrome-api';
import { importJobs, removeAllJobs, removeJob } from '../core/repository';
import {
  parseDelimitedText,
  parseJobs,
  parseWorkbook,
  type Row,
  type RowError,
} from '../shared/importers';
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

export function JobsPanel() {
  const db = getDb();
  const version = useDataVersion();
  const jobs = useQuery(() => db.jobs.toArray(), [version]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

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

  function onRemoveJob(jobId: string, title: string): void {
    if (!window.confirm(`Remove job "${title}" and its analysis results?`)) return;
    void guarded(async () => {
      await removeJob(db, jobId);
      setNotice({ tone: 'ok', text: `Removed job "${title}".` });
    }, 'Could not remove job');
  }

  function onRemoveAllJobs(): void {
    if (
      !window.confirm(
        'Remove ALL jobs and their analysis results? People are kept. This cannot be undone.',
      )
    )
      return;
    void guarded(async () => {
      await removeAllJobs(db);
      setNotice({ tone: 'ok', text: 'All jobs removed.' });
    }, 'Could not remove jobs');
  }

  return (
    <>
      <Section title={`Jobs (${jobs?.length ?? 0})`}>
        {jobs && jobs.length === 0 && (
          <p className="text-[11px] text-slate-500">No jobs yet. Import a file below.</p>
        )}
        {jobs && jobs.length > 0 && (
          <>
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-left text-[11px]">
                <tbody>
                  {jobs.map((job) => (
                    <tr key={job.id} className="border-t border-slate-100">
                      <td className="py-1 pr-2">{job.title || '(no title)'}</td>
                      <td className="pr-2 text-slate-500">{job.id}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="text-red-600 hover:underline disabled:opacity-50"
                          disabled={busy}
                          onClick={() => onRemoveJob(job.id, job.title || job.id)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              className="btn-secondary w-full"
              disabled={busy}
              onClick={onRemoveAllJobs}
            >
              Remove All Jobs
            </button>
          </>
        )}
      </Section>

      <Section title="Import jobs">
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
