import Papa from 'papaparse';
import * as XLSX from '@e965/xlsx';
import type { MatchRecord } from './types';

/** The standard result export has exactly these six columns, in this order. */
export const EXPORT_COLUMNS = [
  'Full Name',
  'User ID',
  'LinkedIn URL',
  'Job ID',
  'Job Title',
  'Match Score',
] as const;

export type ExportRow = [string, string, string, string, string, number];

export function toExportRows(matches: MatchRecord[]): ExportRow[] {
  return [...matches]
    .sort(
      (a, b) =>
        a.fullName.localeCompare(b.fullName) ||
        b.score - a.score ||
        a.jobTitle.localeCompare(b.jobTitle),
    )
    .map((m) => [m.fullName, m.userId, m.linkedinUrl, m.jobId, m.jobTitle, m.score]);
}

/** CSV with a UTF-8 BOM so Excel shows accented names correctly. */
export function toCsv(matches: MatchRecord[]): string {
  const body = Papa.unparse(
    { fields: [...EXPORT_COLUMNS], data: toExportRows(matches) },
    { newline: '\r\n' },
  );
  return '\uFEFF' + body;
}

export function toXlsx(matches: MatchRecord[]): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet([[...EXPORT_COLUMNS], ...toExportRows(matches)]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Matches');
  return XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}
