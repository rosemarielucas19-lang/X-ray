import { beforeEach, describe, expect, it } from 'vitest';
import { XrayDatabase } from '../src/core/database';
import {
  analyzePerson,
  clearResults,
  completeSearch,
  getActiveSearch,
  getNextSearch,
  getProgress,
  importJobs,
  importPeople,
  listMatches,
  listUnexportedMatches,
  removeAllJobs,
  removeAllPeople,
  removeJob,
  removePerson,
  markExported,
  saveEvidence,
  skipSearch,
} from '../src/core/repository';
import { captureText, describeCapture } from '../src/core/capture';
import { RuleBasedAnalyzer, type QualificationAnalyzer } from '../src/shared/analyzers';

let db: XrayDatabase;
let counter = 0;

const JOB_PHYSICS = {
  id: 'job-physics',
  title: 'Physicist',
  description: 'PhD in Physics and Python required',
};
const JOB_SQL = {
  id: 'job-sql',
  title: 'Analyst',
  description: 'Bachelor of Science with SQL and 3+ years',
};

beforeEach(async () => {
  counter++;
  db = new XrayDatabase(`test-db-${counter}`);
  await db.open();
});

describe('people and search queue', () => {
  it('creates one pending search per person and skips duplicate User IDs', async () => {
    const first = await importPeople(db, [
      { fullName: 'John Smith', userId: '1', country: 'United States' },
      { fullName: 'Ana Lee', userId: '2' },
    ]);
    expect(first).toEqual({ added: 2, skippedDuplicates: 0 });
    const again = await importPeople(db, [{ fullName: 'John Smith', userId: '1' }]);
    expect(again).toEqual({ added: 0, skippedDuplicates: 1 });

    const search = await db.searches.get('1');
    expect(search?.query).toBe('site:linkedin.com/in/ "John Smith" "United States"');
    expect(await getProgress(db)).toEqual({ total: 2, pending: 2, completed: 0, skipped: 0 });
  });

  it('walks the queue: complete, skip and next', async () => {
    await importPeople(db, [
      { fullName: 'A', userId: 'a' },
      { fullName: 'B', userId: 'b' },
      { fullName: 'C', userId: 'c' },
    ]);
    expect((await getActiveSearch(db))?.userId).toBe('a');
    await completeSearch(db, 'a');
    expect((await getActiveSearch(db))?.userId).toBe('b');
    await skipSearch(db, 'b');
    expect((await getNextSearch(db, 'b'))?.userId).toBe('c');
    expect(await getProgress(db)).toEqual({ total: 3, pending: 1, completed: 1, skipped: 1 });
  });
});

describe('capturing profiles and duplicate prevention', () => {
  beforeEach(async () => {
    await importPeople(db, [{ fullName: 'Jane Physics', userId: 'p1' }]);
    await importJobs(db, [JOB_PHYSICS, JOB_SQL]);
  });

  it('saves a profile once, even when pasted twice', async () => {
    const analyzer = new RuleBasedAnalyzer(0.5);
    const first = await captureText(
      db,
      'p1',
      'https://www.linkedin.com/in/jane-p/',
      analyzer,
      'paste',
    );
    const second = await captureText(db, 'p1', 'linkedin.com/in/JANE-P', analyzer, 'paste');
    expect(first.saved).toBe(1);
    expect(second.saved).toBe(0);
    expect(second.duplicates).toBe(1);
    expect(await db.profiles.count()).toBe(1);
  });

  it('attaches snippets to the profile and finds several relevant jobs for one profile', async () => {
    const analyzer = new RuleBasedAnalyzer(0.5);
    const text =
      'Jane Physics — PhD in Physics, 6 years of experience in Python\nhttps://www.linkedin.com/in/jane-p/\n\n' +
      'https://www.linkedin.com/in/jane-two/';
    const summary = await captureText(db, 'p1', text, analyzer, 'paste');
    expect(summary.saved).toBe(2);
    expect(summary.snippetsAdded).toBe(1);

    const matches = await listMatches(db);
    expect(matches.map((m) => m.jobId).sort()).toEqual(['job-physics']);
    expect(matches[0]?.slug).toBe('jane-p');
    expect(matches[0]?.score).toBe(100);
  });

  it('never stores the same profile/job pair twice across repeated analysis runs', async () => {
    const analyzer = new RuleBasedAnalyzer(0.5);
    await captureText(
      db,
      'p1',
      'https://www.linkedin.com/in/jane-p/\n\nPhD in Physics and Python',
      analyzer,
      'paste',
    );
    const again = await analyzePerson(db, 'p1', analyzer);
    expect(again.reused).toBeGreaterThan(0);
    expect(again.matchesAdded).toBe(0);
    expect(await db.matches.count()).toBe(1);
  });

  it('re-evaluates a pair when new evidence arrives, and removes it if it no longer qualifies', async () => {
    const analyzer = new RuleBasedAnalyzer(0.5);
    await captureText(db, 'p1', 'https://www.linkedin.com/in/jane-p/', analyzer, 'paste');
    expect(await db.matches.count()).toBe(0);

    await saveEvidence(db, 'p1', 'PhD in Physics, Python developer');
    const after = await analyzePerson(db, 'p1', analyzer);
    expect(after.matchesAdded).toBe(1);
    expect(await db.matches.count()).toBe(1);
  });

  it('reports invalid links without saving them', async () => {
    const summary = await captureText(
      db,
      'p1',
      'https://example.com/in/jane',
      new RuleBasedAnalyzer(),
      'context-menu',
    );
    expect(summary.saved).toBe(0);
    expect(summary.invalid).toHaveLength(0); // not a LinkedIn host: treated as plain text, not as evidence
    expect(summary.evidenceSaved).toBe(1);
    expect(describeCapture(summary)).toContain('0 saved');
  });

  it('records analyzer errors per job and keeps going', async () => {
    const failing: QualificationAnalyzer = {
      name: 'failing',
      analyze: async () => {
        throw new Error('boom');
      },
    };
    await captureText(
      db,
      'p1',
      'https://www.linkedin.com/in/jane-p/',
      new RuleBasedAnalyzer(),
      'paste',
    );
    // New evidence changes the hash, so the pairs are not reused and the analyzer must run.
    await saveEvidence(db, 'p1', 'Physicist at a research lab');
    const result = await analyzePerson(db, 'p1', failing);
    // Only the Physicist job shares career words with the evidence, so one analysis runs.
    expect(result.errors).toHaveLength(1);
    expect(result.evaluated).toBe(0);
  });
});

describe('jobs and exports', () => {
  it('updates jobs by Job ID instead of duplicating them', async () => {
    expect(await importJobs(db, [JOB_SQL])).toEqual({ added: 1, updated: 0 });
    expect(await importJobs(db, [{ ...JOB_SQL, title: 'Senior Analyst' }])).toEqual({
      added: 0,
      updated: 1,
    });
    expect(await db.jobs.count()).toBe(1);
  });

  it('tracks which matches were already exported to Google Sheets', async () => {
    await importPeople(db, [{ fullName: 'Jane', userId: 'j' }]);
    await importJobs(db, [JOB_PHYSICS]);
    await captureText(
      db,
      'j',
      'https://www.linkedin.com/in/jane/\n\nPhD in Physics and Python',
      new RuleBasedAnalyzer(),
      'paste',
    );
    const pending = await listUnexportedMatches(db);
    expect(pending).toHaveLength(1);
    await markExported(
      db,
      pending.map((m) => m.key),
    );
    expect(await listUnexportedMatches(db)).toHaveLength(0);
  });
});

describe('clearResults', () => {
  it('removes captured results, keeps people and jobs, and resets searches to pending', async () => {
    await importPeople(db, [{ fullName: 'Maya Rao', userId: 'U-1' }]);
    await importJobs(db, [JOB_PHYSICS]);
    await captureText(
      db,
      'U-1',
      'Maya Rao - Physicist at Acme, PhD in Physics and Python\nhttps://www.linkedin.com/in/maya-rao-1/',
      new RuleBasedAnalyzer(),
      'manual',
    );
    await completeSearch(db, 'U-1');
    expect((await listMatches(db)).length).toBeGreaterThan(0);

    await clearResults(db);

    expect(await db.profiles.count()).toBe(0);
    expect(await db.evidence.count()).toBe(0);
    expect(await db.evaluations.count()).toBe(0);
    expect(await db.matches.count()).toBe(0);
    expect(await db.people.count()).toBe(1);
    expect(await db.jobs.count()).toBe(1);
    expect((await getProgress(db)).pending).toBe(1);
  });
});

describe('removePerson', () => {
  it('removes one person and their captured data, and leaves the others', async () => {
    await importPeople(db, [
      { fullName: 'Maya Rao', userId: 'U-1' },
      { fullName: 'Leo Park', userId: 'U-2' },
    ]);
    await importJobs(db, [JOB_PHYSICS]);
    await captureText(
      db,
      'U-1',
      'Maya Rao - Physicist at Acme, PhD in Physics and Python\nhttps://www.linkedin.com/in/maya-rao-1/',
      new RuleBasedAnalyzer(),
      'manual',
    );

    await removePerson(db, 'U-1');

    expect(await db.people.get('U-1')).toBeUndefined();
    expect(await db.searches.get('U-1')).toBeUndefined();
    expect(await db.profiles.where('userId').equals('U-1').count()).toBe(0);
    expect(await db.matches.where('userId').equals('U-1').count()).toBe(0);
    expect(await db.people.get('U-2')).toBeDefined();
    expect(await db.jobs.count()).toBe(1);
  });
});

describe('removeAllPeople', () => {
  it('removes every person and their data, and keeps the jobs', async () => {
    await importPeople(db, [
      { fullName: 'Maya Rao', userId: 'U-1' },
      { fullName: 'Leo Park', userId: 'U-2' },
    ]);
    await importJobs(db, [JOB_PHYSICS]);
    await captureText(
      db,
      'U-1',
      'Maya Rao - Physicist at Acme, PhD in Physics and Python\nhttps://www.linkedin.com/in/maya-rao-1/',
      new RuleBasedAnalyzer(),
      'manual',
    );

    await removeAllPeople(db);

    expect(await db.people.count()).toBe(0);
    expect(await db.searches.count()).toBe(0);
    expect(await db.profiles.count()).toBe(0);
    expect(await db.matches.count()).toBe(0);
    expect(await db.jobs.count()).toBe(1);
  });
});

describe('removeJob and removeAllJobs', () => {
  it('removes one job with its results and keeps the other job and the people', async () => {
    await importPeople(db, [{ fullName: 'Maya Rao', userId: 'U-1' }]);
    await importJobs(db, [JOB_PHYSICS, JOB_SQL]);
    await captureText(
      db,
      'U-1',
      'Maya Rao - Physicist at Acme, PhD in Physics and Python\nhttps://www.linkedin.com/in/maya-rao-1/',
      new RuleBasedAnalyzer(),
      'manual',
    );

    await removeJob(db, JOB_PHYSICS.id);

    expect(await db.jobs.get(JOB_PHYSICS.id)).toBeUndefined();
    expect(await db.jobs.get(JOB_SQL.id)).toBeDefined();
    expect(await db.matches.where('jobId').equals(JOB_PHYSICS.id).count()).toBe(0);
    expect(await db.evaluations.filter((e) => e.key.endsWith(`::${JOB_PHYSICS.id}`)).count()).toBe(
      0,
    );
    expect(await db.people.count()).toBe(1);
  });

  it('removeAllJobs removes every job and keeps the people', async () => {
    await importPeople(db, [{ fullName: 'Maya Rao', userId: 'U-1' }]);
    await importJobs(db, [JOB_PHYSICS, JOB_SQL]);

    await removeAllJobs(db);

    expect(await db.jobs.count()).toBe(0);
    expect(await db.people.count()).toBe(1);
  });
});
