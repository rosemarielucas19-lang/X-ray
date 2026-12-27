import Papa from 'papaparse';
import * as XLSX from '@e965/xlsx';
import { JobInputSchema, PersonInputSchema } from './schemas';
import type { PersonInput } from './types';
import { stableHash } from './util';

export type Row = Record<string, unknown>;

export interface RowError {
  row: number;
  message: string;
}

export interface ImportResult<T> {
  items: T[];
  errors: RowError[];
}

/** Header aliases, compared after lowercasing and collapsing spaces, underscores and dashes. */
const PERSON_ALIASES = {
  fullName: ['full name', 'fullname', 'name'],
  firstName: ['first name', 'firstname', 'first', 'given name'],
  lastName: ['last name', 'lastname', 'last', 'surname', 'family name'],
  userId: ['user id', 'userid', 'id'],
  issueUrl: ['issue url', 'issueurl', 'url'],
  country: ['country', 'location'],
  age: ['age'],
} as const;

const JOB_ALIASES = {
  id: ['job id', 'jobid', 'id', 'task id'],
  title: ['job title', 'title', 'name', 'role'],
  description: ['description', 'job description', 'jd', 'requirements'],
  issueUrl: ['issue url', 'url', 'link'],
} as const;

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

type AliasMap = Record<string, readonly string[]>;

/** Maps each logical field to the actual header found in the file, if any. */
function mapHeaders(headers: string[], aliases: AliasMap): Record<string, string | undefined> {
  const mapping: Record<string, string | undefined> = {};
  for (const header of headers) {
    const normalized = normalizeHeader(header);
    for (const [field, names] of Object.entries(aliases)) {
      if (mapping[field] === undefined && names.includes(normalized)) {
        mapping[field] = header;
      }
    }
  }
  return mapping;
}

function cell(row: Row, mapping: Record<string, string | undefined>, field: string): string {
  const header = mapping[field];
  if (header === undefined) return '';
  const value = row[header];
  return value === undefined || value === null ? '' : String(value).trim();
}

/** Parses comma, tab or semicolon delimited text whose first line is a header. */
export function parseDelimitedText(text: string): Row[] {
  const result = Papa.parse<Row>(text.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';'],
  });
  return result.data;
}

/** Reads the first sheet of an XLSX/XLS/CSV workbook. */
export function parseWorkbook(buffer: ArrayBuffer): Row[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstName = workbook.SheetNames[0];
  if (!firstName) return [];
  const sheet = workbook.Sheets[firstName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json<Row>(sheet, { defval: '' });
}

/** Converts a 2D array (e.g. Google Sheets values) with a header row into row objects. */
export function rowsFromMatrix(matrix: string[][]): Row[] {
  const [header, ...body] = matrix;
  if (!header) return [];
  return body
    .filter((line) => line.some((value) => value.trim() !== ''))
    .map((line) => Object.fromEntries(header.map((name, i) => [name, line[i] ?? ''])));
}

export function parsePeople(rows: Row[]): ImportResult<PersonInput> {
  const headers = Object.keys(rows[0] ?? {});
  const mapping = mapHeaders(headers, PERSON_ALIASES);
  const hasName =
    mapping.fullName !== undefined ||
    mapping.firstName !== undefined ||
    mapping.lastName !== undefined;
  const missing: string[] = [];
  if (!hasName) missing.push('Full Name (or First Name and Last Name)');
  if (mapping.userId === undefined) missing.push('User ID');
  if (rows.length > 0 && missing.length > 0) {
    throw new Error(`Missing required column(s): ${missing.join(', ')}.`);
  }

  const items: PersonInput[] = [];
  const errors: RowError[] = [];
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const rowNumber = index + 2; // +1 for the header, +1 for 1-based numbering
    const ageText = cell(row, mapping, 'age');
    let age: number | undefined;
    if (ageText !== '') {
      age = Number(ageText);
      if (!Number.isInteger(age)) {
        errors.push({ row: rowNumber, message: `Age "${ageText}" is not a whole number` });
        return;
      }
    }
    // Use "Full Name" when present; otherwise build it from First Name and Last Name.
    const fullName =
      cell(row, mapping, 'fullName') ||
      [cell(row, mapping, 'firstName'), cell(row, mapping, 'lastName')].filter(Boolean).join(' ');
    const candidate = {
      fullName,
      userId: cell(row, mapping, 'userId'),
      issueUrl: cell(row, mapping, 'issueUrl') || undefined,
      country: cell(row, mapping, 'country') || undefined,
      age,
    };
    const parsed = PersonInputSchema.safeParse(candidate);
    if (!parsed.success) {
      errors.push({
        row: rowNumber,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
      return;
    }
    if (seen.has(parsed.data.userId)) {
      errors.push({
        row: rowNumber,
        message: `Duplicate User ID "${parsed.data.userId}" in file (first kept)`,
      });
      return;
    }
    seen.add(parsed.data.userId);
    items.push(parsed.data);
  });

  return { items, errors };
}

export function parseJobs(
  rows: Row[],
): ImportResult<{ id: string; title: string; description: string; issueUrl?: string }> {
  const mapping = mapHeaders(Object.keys(rows[0] ?? {}), JOB_ALIASES);
  if (rows.length > 0 && mapping.description === undefined) {
    throw new Error('Missing required column: Description (or Job Description).');
  }
  const items: { id: string; title: string; description: string; issueUrl?: string }[] = [];
  const errors: RowError[] = [];

  rows.forEach((row, index) => {
    const description = cell(row, mapping, 'description');
    const title = cell(row, mapping, 'title') || `Job ${index + 1}`;
    const id = cell(row, mapping, 'id') || `job-${stableHash(`${title}\n${description}`)}`;
    const parsed = JobInputSchema.safeParse({
      id,
      title,
      description,
      issueUrl: cell(row, mapping, 'issueUrl') || undefined,
    });
    if (!parsed.success) {
      errors.push({
        row: index + 2,
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
      return;
    }
    items.push(parsed.data);
  });

  return { items, errors };
}
