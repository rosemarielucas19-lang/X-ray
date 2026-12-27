import { describe, expect, it } from 'vitest';
import { parseLinkedInProfileUrl, extractLinkedInUrls } from '../src/shared/linkedin';
import { buildGoogleSearchUrl, buildXrayQuery } from '../src/shared/query';
import { splitCaptureBlocks } from '../src/shared/paste';
import {
  parseDelimitedText,
  parseJobs,
  parsePeople,
  rowsFromMatrix,
} from '../src/shared/importers';
import { toCsv, toExportRows, toXlsx, EXPORT_COLUMNS } from '../src/shared/export';
import { appendResults } from '../src/shared/sheets';
import { extractRequirements } from '../src/shared/qualifications';
import {
  RuleBasedAnalyzer,
  parseModelJson,
  OllamaAnalyzer,
  createAnalyzer,
} from '../src/shared/analyzers';
import { SettingsSchema } from '../src/shared/schemas';
import * as XLSX from '@e965/xlsx';
import type { MatchRecord } from '../src/shared/types';

describe('LinkedIn URL handling', () => {
  it('normalizes profile URLs to a canonical https form', () => {
    const result = parseLinkedInProfileUrl('http://uk.linkedin.com/in/Jane-Doe/en?trk=abc#x');
    expect(result).toEqual({
      ok: true,
      slug: 'jane-doe',
      url: 'https://www.linkedin.com/in/jane-doe/',
    });
  });

  it('accepts URLs without a protocol', () => {
    const result = parseLinkedInProfileUrl('linkedin.com/in/john-smith');
    expect(result.ok && result.url).toBe('https://www.linkedin.com/in/john-smith/');
  });

  it('rejects non-LinkedIn hosts, company pages and empty values', () => {
    expect(parseLinkedInProfileUrl('https://example.com/in/jane').ok).toBe(false);
    expect(parseLinkedInProfileUrl('https://www.linkedin.com/company/acme').ok).toBe(false);
    expect(parseLinkedInProfileUrl('   ').ok).toBe(false);
  });

  it('extracts and de-duplicates many URLs from free text', () => {
    const text = `
      https://www.linkedin.com/in/alice/ and linkedin.com/in/bob.
      https://www.linkedin.com/in/alice/?trk=dup
      https://www.linkedin.com/company/nope
    `;
    const { valid, invalid } = extractLinkedInUrls(text);
    expect(valid.map((v) => v.slug)).toEqual(['alice', 'bob']);
    expect(invalid).toHaveLength(0); // company URLs are not matched by the /in/ pattern at all
  });
});

describe('query generation', () => {
  it('builds the documented X-ray query and encodes the Google URL', () => {
    const query = buildXrayQuery({ fullName: 'John Smith', country: 'United States' });
    expect(query).toBe('site:linkedin.com/in/ "John Smith" "United States"');
    expect(buildGoogleSearchUrl(query)).toBe(
      'https://www.google.com/search?q=' + encodeURIComponent(query),
    );
  });

  it('omits the country when absent and strips embedded quotes', () => {
    expect(buildXrayQuery({ fullName: ' Ana "Ace"  Lee ' })).toBe(
      'site:linkedin.com/in/ "Ana Ace Lee"',
    );
  });
});

describe('capture blocks', () => {
  it('treats URL-only blocks as profiles and text-with-URL blocks as snippets', () => {
    const blocks = splitCaptureBlocks(
      'https://www.linkedin.com/in/a1\nhttps://www.linkedin.com/in/a2\n\nJane, PhD Physics\nhttps://www.linkedin.com/in/b1',
    );
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.urls.map((u) => u.slug)).toEqual(['a1', 'a2']);
    expect(blocks[0]?.snippet).toBeUndefined();
    expect(blocks[1]?.urls[0]?.slug).toBe('b1');
    expect(blocks[1]?.snippet).toBe('Jane, PhD Physics');
  });
});

describe('people import', () => {
  it('maps headers case-insensitively and reports bad rows without stopping', () => {
    const rows = parseDelimitedText(
      'Full Name,User ID,Issue URL,Country,Age\nJohn Smith,1001,,United States,34\n,1002,,,\nAna Lee,1003,,Peru,abc\nJohn Smith,1001,,,',
    );
    const { items, errors } = parsePeople(rows);
    expect(items).toEqual([
      {
        fullName: 'John Smith',
        userId: '1001',
        country: 'United States',
        age: 34,
        issueUrl: undefined,
      },
    ]);
    expect(errors.map((e) => e.row)).toEqual([3, 4, 5]);
  });

  it('accepts tab-separated data with alternative header names', () => {
    const rows = parseDelimitedText('name\tuser_id\tlocation\nMaya Rao\tU-9\tIndia');
    const { items } = parsePeople(rows);
    expect(items[0]).toMatchObject({ fullName: 'Maya Rao', userId: 'U-9', country: 'India' });
  });

  it('fails clearly when required columns are missing', () => {
    expect(() => parsePeople(parseDelimitedText('Name,Country\nX,Y'))).toThrow(/User ID/);
    expect(() => parsePeople(parseDelimitedText('User ID\n5'))).toThrow(/Full Name/);
  });

  it('builds the full name from separate first and last name columns', () => {
    const rows = parseDelimitedText(
      'First Name,Last Name,User ID,Country\nJohn,Smith,1001,United States\nAna,,1002,Peru\n,,1003,',
    );
    const { items, errors } = parsePeople(rows);
    expect(items.map((p) => p.fullName)).toEqual(['John Smith', 'Ana']);
    expect(items[0]).toMatchObject({ userId: '1001', country: 'United States' });
    expect(errors.map((e) => e.row)).toEqual([4]);
  });

  it('accepts first_name / last_name headers and prefers Full Name when both exist', () => {
    const rows = parseDelimitedText('first_name,last_name,Full Name,User ID\nJo,Lin,Joanna Lin,9');
    expect(parsePeople(rows).items[0]?.fullName).toBe('Joanna Lin');
    const onlyParts = parseDelimitedText('first_name,last_name,User ID\nJo,Lin,9');
    expect(parsePeople(onlyParts).items[0]?.fullName).toBe('Jo Lin');
  });

  it('reads Google Sheets style matrices', () => {
    const rows = rowsFromMatrix([
      ['Full Name', 'User ID'],
      ['Carla Diaz', '77'],
      ['', ''],
    ]);
    expect(parsePeople(rows).items).toEqual([{ fullName: 'Carla Diaz', userId: '77' }]);
  });
});

describe('job import', () => {
  it('requires a description and derives stable IDs when none is given', () => {
    const rows = parseDelimitedText(
      'Job Title,Description\nData Analyst,Needs SQL and a Master of Science\nNo desc,',
    );
    const first = parseJobs(rows);
    expect(first.items).toHaveLength(1);
    expect(first.items[0]?.id).toMatch(/^job-[0-9a-f]{8}$/);
    expect(first.errors).toHaveLength(1);
    const again = parseJobs(rows);
    expect(again.items[0]?.id).toBe(first.items[0]?.id);
  });
});

describe('qualification extraction and rule-based matching', () => {
  const description = `We need a PhD in Physics or a Master's degree, 5+ years of experience,
    strong Python and SQL skills, and a CPA license is a plus.`;

  it('extracts degrees, skills, certifications and experience years', () => {
    const labels = extractRequirements(description).map((r) => r.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        'PhD / doctorate',
        "Master's degree",
        'Physics',
        'Python',
        'SQL',
        'CPA license',
        '5+ years of experience',
      ]),
    );
  });

  it('scores profiles by the share of evidenced qualifications', async () => {
    const analyzer = new RuleBasedAnalyzer(0.5);
    const result = await analyzer.analyze({
      fullName: 'Lee Park',
      jobTitle: 'Scientist',
      jobDescription: description,
      profileUrl: 'https://www.linkedin.com/in/lee-park/',
      evidence: 'Lee Park · PhD in Physics · 8 years of experience building Python pipelines',
    });
    expect(result.matched).toEqual(
      expect.arrayContaining(['PhD / doctorate', 'Physics', 'Python', '5+ years of experience']),
    );
    expect(result.missing).toEqual(expect.arrayContaining(['SQL']));
    expect(result.relevant).toBe(true);
    expect(result.score).toBeCloseTo(result.matched.length / result.requirements.length);
  });

  it('is not relevant when nothing matches, or when the job has no detectable qualifications', async () => {
    const analyzer = new RuleBasedAnalyzer(0.5);
    const none = await analyzer.analyze({
      fullName: 'X Y',
      jobTitle: 'T',
      jobDescription: description,
      profileUrl: 'u',
      evidence: 'Enjoys gardening',
    });
    expect(none.relevant).toBe(false);
    const noRules = await analyzer.analyze({
      fullName: 'X',
      jobTitle: 'T',
      jobDescription: 'Be nice.',
      profileUrl: 'u',
      evidence: 'PhD',
    });
    expect(noRules.relevant).toBe(false);
    expect(noRules.requirements).toEqual([]);
  });
});

describe('AI analyzer responses', () => {
  it('extracts JSON from prose and code fences', () => {
    const parsed = parseModelJson('Here you go:\n```json\n{"matched":["SQL"],"score":0.5}\n```');
    expect(parsed).toEqual({ requirements: [], matched: ['SQL'], missing: [], score: 0.5 });
  });

  it('rejects responses with no JSON object', () => {
    expect(() => parseModelJson('no json here')).toThrow(/JSON/);
  });

  it('calls Ollama locally and maps the response', async () => {
    const calls: { url: string; body: string }[] = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, body: String(init?.body) });
      return new Response(
        JSON.stringify({
          response: '{"matched":["Python"],"missing":[],"requirements":["Python"],"score":1}',
        }),
        { status: 200 },
      );
    };
    const analyzer = new OllamaAnalyzer('http://localhost:11434/', 'llama3.1', {
      threshold: 0.5,
      fetchImpl,
    });
    const result = await analyzer.analyze({
      fullName: 'A',
      jobTitle: 'J',
      jobDescription: 'Python',
      profileUrl: 'p',
      evidence: 'Python dev',
    });
    expect(calls[0]?.url).toBe('http://localhost:11434/api/generate');
    expect(result.relevant).toBe(true);
    expect(result.score).toBe(1);
  });

  it('refuses to build a Claude or OpenAI analyzer without a key', () => {
    const settings = SettingsSchema.parse({ analyzerKind: 'claude' });
    expect(() => createAnalyzer(settings)).toThrow(/API key/);
    expect(createAnalyzer(SettingsSchema.parse({})).name).toBe('rule');
  });
});

describe('export', () => {
  const match: MatchRecord = {
    key: 'u1::jane::job-1',
    userId: 'u1',
    fullName: 'Jane Doe',
    linkedinUrl: 'https://www.linkedin.com/in/jane/',
    slug: 'jane',
    jobId: 'job-1',
    jobTitle: 'Analyst',
    score: 75,
    matchedQualifications: ['SQL'],
    missingQualifications: [],
    method: 'rule',
    createdAt: 1,
  };

  it('defines exactly six export columns', () => {
    expect(EXPORT_COLUMNS).toHaveLength(6);
    expect(toExportRows([match])[0]).toHaveLength(6);
  });

  it('writes a CSV with exactly the six headers and a BOM', () => {
    const csv = toCsv([match]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trim().split(/\r?\n/);
    expect(lines[0]).toBe('Full Name,User ID,LinkedIn URL,Job ID,Job Title,Match Score');
    expect(lines[1]).toBe('Jane Doe,u1,https://www.linkedin.com/in/jane/,job-1,Analyst,75');
  });

  it('writes a readable XLSX workbook', () => {
    const buffer = toXlsx([match]);
    const book = XLSX.read(buffer, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0] ?? ''] ?? {}, {
      header: 1,
    });
    expect(rows[0]).toEqual([...EXPORT_COLUMNS]);
    expect(rows[1]?.[5]).toBe(75);
  });

  it('appends to Google Sheets with the header only when the sheet is empty', async () => {
    const bodies: string[] = [];
    const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
      if (init?.method === 'POST') {
        bodies.push(String(init.body));
        return new Response(JSON.stringify({ updates: { updatedRows: 2 } }), { status: 200 });
      }
      return new Response(JSON.stringify({ values: url.includes('A1%3AF1') ? [] : [] }), {
        status: 200,
      });
    };
    const ctx = { getToken: async () => 'tok', fetchImpl };
    const result = await appendResults(ctx, 'sheet-id', 'Sheet1', toExportRows([match]));
    expect(result).toEqual({ updatedRows: 2, headerWritten: true });
    expect(JSON.parse(bodies[0] ?? '{}').values[0]).toEqual([...EXPORT_COLUMNS]);
  });
});
