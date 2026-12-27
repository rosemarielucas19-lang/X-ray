/**
 * Google Sheets API v4 helpers. The access token comes from chrome.identity (OAuth 2.0);
 * the functions here only take a token and a fetch implementation, so they are testable.
 */
import type { FetchLike } from './analyzers';
import { EXPORT_COLUMNS, type ExportRow } from './export';

export interface SheetsContext {
  getToken: () => Promise<string>;
  fetchImpl: FetchLike;
}

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

export function buildRange(sheetName: string, cells = 'A1'): string {
  return `${sheetName}!${cells}`;
}

async function call<T>(ctx: SheetsContext, url: string, init: RequestInit = {}): Promise<T> {
  const token = await ctx.getToken();
  const response = await ctx.fetchImpl(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Google Sheets API ${response.status}: ${detail.slice(0, 300)}`);
  }
  return (await response.json()) as T;
}

/** Reads a range as a 2D array of strings. Empty cells are returned as "". */
export async function readSheetValues(
  ctx: SheetsContext,
  spreadsheetId: string,
  range: string,
): Promise<string[][]> {
  const url = `${API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`;
  const json = await call<{ values?: unknown[][] }>(ctx, url);
  return (json.values ?? []).map((row) =>
    row.map((value) => (value === undefined || value === null ? '' : String(value))),
  );
}

/**
 * Appends result rows to a sheet. The header row is written only when the first row of
 * the target sheet is empty, so repeated exports do not duplicate the header.
 */
export async function appendResults(
  ctx: SheetsContext,
  spreadsheetId: string,
  sheetName: string,
  rows: ExportRow[],
): Promise<{ updatedRows: number; headerWritten: boolean }> {
  const existing = await readSheetValues(ctx, spreadsheetId, buildRange(sheetName, 'A1:F1'));
  const headerWritten = existing.length === 0 || existing[0]?.every((v) => v === '') === true;
  const values: (string | number)[][] = headerWritten ? [[...EXPORT_COLUMNS], ...rows] : rows;

  const url =
    `${API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(buildRange(sheetName))}:append` +
    '?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS';
  const json = await call<{ updates?: { updatedRows?: number } }>(ctx, url, {
    method: 'POST',
    body: JSON.stringify({ values }),
  });
  return { updatedRows: json.updates?.updatedRows ?? 0, headerWritten };
}
