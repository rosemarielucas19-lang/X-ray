import type { QualificationAnalyzer } from '../shared/analyzers';
import { buildXrayQuery, SEARCH_COUNTRY } from '../shared/query';
import { careerOverlapsJob } from '../shared/career-match';
import { pairKey, parseLinkedInProfileUrl, profileKey } from '../shared/linkedin';
import { stableHash } from '../shared/util';
import type {
  PersonInput,
  ProgressSummary,
  SearchRecord,
  ProfileSource,
  MatchRecord,
} from '../shared/types';
import type { XrayDatabase } from './database';

export interface ImportPeopleResult {
  added: number;
  skippedDuplicates: number;
}

/** Adds people and creates one pending X-ray search per new person. Existing User IDs are skipped. */
export async function importPeople(
  db: XrayDatabase,
  inputs: PersonInput[],
): Promise<ImportPeopleResult> {
  return db.transaction('rw', db.people, db.searches, async () => {
    const known = new Set((await db.people.toCollection().primaryKeys()) as string[]);
    let order = await db.people.count();
    const now = Date.now();
    let added = 0;
    let skippedDuplicates = 0;

    for (const input of inputs) {
      if (known.has(input.userId)) {
        skippedDuplicates++;
        continue;
      }
      known.add(input.userId);
      await db.people.add({ ...input, order, createdAt: now });
      await db.searches.add({
        userId: input.userId,
        fullName: input.fullName,
        country: SEARCH_COUNTRY,
        query: buildXrayQuery({ fullName: input.fullName }),
        status: 'pending',
        order,
        updatedAt: now,
      });
      order++;
      added++;
    }
    return { added, skippedDuplicates };
  });
}

export async function importJobs(
  db: XrayDatabase,
  jobs: { id: string; title: string; description: string; issueUrl?: string }[],
): Promise<{ added: number; updated: number }> {
  const now = Date.now();
  let added = 0;
  let updated = 0;
  for (const job of jobs) {
    const existing = await db.jobs.get(job.id);
    await db.jobs.put({ ...job, createdAt: existing?.createdAt ?? now });
    if (existing) updated++;
    else added++;
  }
  return { added, updated };
}

export type SaveProfileResult =
  | { status: 'saved'; slug: string; url: string }
  | { status: 'duplicate'; slug: string; url: string }
  | { status: 'invalid'; raw: string; reason: string };

/** Validates and stores one profile URL for a person. Duplicates are reported, not stored twice. */
export async function saveProfileUrl(
  db: XrayDatabase,
  userId: string,
  rawUrl: string,
  source: ProfileSource,
  locationStatus?: 'us' | 'unknown',
): Promise<SaveProfileResult> {
  const parsed = parseLinkedInProfileUrl(rawUrl);
  if (!parsed.ok) return { status: 'invalid', raw: rawUrl, reason: parsed.reason };

  const key = profileKey(userId, parsed.slug);
  const existing = await db.profiles.get(key);
  if (existing) return { status: 'duplicate', slug: parsed.slug, url: parsed.url };

  await db.profiles.add({
    key,
    userId,
    slug: parsed.slug,
    url: parsed.url,
    source,
    snippets: [],
    locationStatus,
    createdAt: Date.now(),
  });
  return { status: 'saved', slug: parsed.slug, url: parsed.url };
}

/** Attaches a snippet to a profile. Identical snippets are stored once. */
export async function addProfileSnippet(
  db: XrayDatabase,
  userId: string,
  slug: string,
  snippet: string,
): Promise<boolean> {
  const profile = await db.profiles.get(profileKey(userId, slug));
  if (!profile || profile.snippets.includes(snippet)) return false;
  await db.profiles.update(profile.key, { snippets: [...profile.snippets, snippet] });
  return true;
}

/** Stores free text that has no profile URL (for example, selected text on a search page). */
export async function saveEvidence(
  db: XrayDatabase,
  userId: string,
  text: string,
): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const exists = await db.evidence
    .where('userId')
    .equals(userId)
    .and((e) => e.text === trimmed)
    .count();
  if (exists > 0) return false;
  await db.evidence.add({ userId, text: trimmed, createdAt: Date.now() });
  return true;
}

export async function countProfiles(db: XrayDatabase, userId: string): Promise<number> {
  return db.profiles.where('userId').equals(userId).count();
}

export interface AnalysisSummary {
  evaluated: number;
  reused: number;
  matchesAdded: number;
  /** Pairs skipped because the profile's career text shares no word with the job. */
  careerMismatch: number;
  errors: string[];
}

/**
 * Compares every captured profile of a person with every imported job. Pairs whose evidence
 * and job description are unchanged since the last run are reused, not re-analyzed, so
 * repeated runs never create duplicate matches or repeat paid AI calls.
 */
export async function analyzePerson(
  db: XrayDatabase,
  userId: string,
  analyzer: QualificationAnalyzer,
): Promise<AnalysisSummary> {
  const person = await db.people.get(userId);
  if (!person) throw new Error(`Unknown person: ${userId}`);

  const [profiles, freeText, jobs] = await Promise.all([
    db.profiles.where('userId').equals(userId).toArray(),
    db.evidence.where('userId').equals(userId).toArray(),
    db.jobs.toArray(),
  ]);
  const summary: AnalysisSummary = {
    evaluated: 0,
    reused: 0,
    matchesAdded: 0,
    careerMismatch: 0,
    errors: [],
  };
  const extraText = freeText.map((e) => e.text);

  for (const profile of profiles) {
    const evidence = [person.fullName, ...profile.snippets, ...extraText].join('\n');
    for (const job of jobs) {
      const key = pairKey(userId, profile.slug, job.id);
      // The analyzer is part of the key, so switching analyzers re-scores instead of reusing old results.
      const hash = stableHash(`${analyzer.name}\u0000${evidence}\u0000${job.description}`);
      const prior = await db.evaluations.get(key);
      if (prior?.evidenceHash === hash) {
        summary.reused++;
        continue;
      }
      // The profile's career text must share a meaningful word with the job before it can match.
      if (!careerOverlapsJob(evidence, job, person.fullName)) {
        await db.evaluations.put({
          key,
          userId,
          evidenceHash: hash,
          relevant: false,
          score: 0,
          updatedAt: Date.now(),
        });
        await db.matches.delete(key);
        summary.careerMismatch++;
        continue;
      }
      try {
        const result = await analyzer.analyze({
          fullName: person.fullName,
          country: person.country,
          jobTitle: job.title,
          jobDescription: job.description,
          profileUrl: profile.url,
          evidence,
        });
        const score = Math.round(result.score * 100);
        const now = Date.now();
        await db.evaluations.put({
          key,
          userId,
          evidenceHash: hash,
          relevant: result.relevant,
          score,
          updatedAt: now,
        });

        if (result.relevant) {
          const existing = await db.matches.get(key);
          const match: MatchRecord = {
            key,
            userId,
            fullName: person.fullName,
            linkedinUrl: profile.url,
            slug: profile.slug,
            jobId: job.id,
            jobTitle: job.title,
            score,
            matchedQualifications: result.matched,
            missingQualifications: result.missing,
            method: result.method,
            createdAt: existing?.createdAt ?? now,
            sheetsExportedAt: existing?.sheetsExportedAt,
          };
          await db.matches.put(match);
          if (!existing) summary.matchesAdded++;
        } else {
          await db.matches.delete(key);
        }
        summary.evaluated++;
      } catch (error) {
        summary.errors.push(
          `${job.title}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  return summary;
}

/** Returns the active pending search: the preferred one if still pending, otherwise the first pending. */
export async function getActiveSearch(
  db: XrayDatabase,
  preferredUserId?: string,
): Promise<SearchRecord | undefined> {
  if (preferredUserId) {
    const preferred = await db.searches.get(preferredUserId);
    if (preferred?.status === 'pending') return preferred;
  }
  const pending = await db.searches.where('status').equals('pending').sortBy('order');
  return pending[0];
}

/** The next pending search after the given person, wrapping to the start of the queue. */
export async function getNextSearch(
  db: XrayDatabase,
  afterUserId?: string,
): Promise<SearchRecord | undefined> {
  const pending = await db.searches.where('status').equals('pending').sortBy('order');
  if (pending.length === 0) return undefined;
  const current = afterUserId ? await db.searches.get(afterUserId) : undefined;
  if (!current) return pending[0];
  return pending.find((s) => s.order > current.order) ?? pending[0];
}

export async function completeSearch(db: XrayDatabase, userId: string): Promise<void> {
  await db.searches.update(userId, {
    status: 'completed',
    completedAt: Date.now(),
    updatedAt: Date.now(),
  });
}

export async function skipSearch(db: XrayDatabase, userId: string): Promise<void> {
  await db.searches.update(userId, { status: 'skipped', updatedAt: Date.now() });
}

export async function getProgress(db: XrayDatabase): Promise<ProgressSummary> {
  const all = await db.searches.toArray();
  return {
    total: all.length,
    pending: all.filter((s) => s.status === 'pending').length,
    completed: all.filter((s) => s.status === 'completed').length,
    skipped: all.filter((s) => s.status === 'skipped').length,
  };
}

export async function listMatches(db: XrayDatabase): Promise<MatchRecord[]> {
  return db.matches.toArray();
}

export async function listUnexportedMatches(db: XrayDatabase): Promise<MatchRecord[]> {
  return db.matches.filter((m) => m.sheetsExportedAt === undefined).toArray();
}

export async function markExported(
  db: XrayDatabase,
  keys: string[],
  at = Date.now(),
): Promise<void> {
  await db.matches.bulkUpdate(keys.map((key) => ({ key, changes: { sheetsExportedAt: at } })));
}

/**
 * Clears every captured result (profiles, evidence, evaluations and matches). People and jobs
 * stay, and every person's search goes back to pending so matching can start again.
 */
export async function clearResults(db: XrayDatabase): Promise<void> {
  await db.transaction(
    'rw',
    [db.profiles, db.evidence, db.evaluations, db.matches, db.searches],
    async () => {
      await db.profiles.clear();
      await db.evidence.clear();
      await db.evaluations.clear();
      await db.matches.clear();
      await db.searches.toCollection().modify((search) => {
        search.status = 'pending';
        delete search.completedAt;
        search.updatedAt = Date.now();
      });
    },
  );
}

/**
 * Removes one person and everything captured for them (search, profiles, evidence,
 * evaluations and matches). Jobs and other people are not affected.
 */
export async function removePerson(db: XrayDatabase, userId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.people, db.searches, db.profiles, db.evidence, db.evaluations, db.matches],
    async () => {
      await db.profiles.where('userId').equals(userId).delete();
      await db.evidence.where('userId').equals(userId).delete();
      await db.evaluations.where('userId').equals(userId).delete();
      await db.matches.where('userId').equals(userId).delete();
      await db.searches.delete(userId);
      await db.people.delete(userId);
    },
  );
}

/** Removes every person and all captured data. Jobs are kept. */
export async function removeAllPeople(db: XrayDatabase): Promise<void> {
  await db.transaction(
    'rw',
    [db.people, db.searches, db.profiles, db.evidence, db.evaluations, db.matches],
    async () => {
      await db.profiles.clear();
      await db.evidence.clear();
      await db.evaluations.clear();
      await db.matches.clear();
      await db.searches.clear();
      await db.people.clear();
    },
  );
}

/**
 * Removes one job and the analysis results and matches that refer to it. People and the
 * captured profiles are kept.
 */
export async function removeJob(db: XrayDatabase, jobId: string): Promise<void> {
  await db.transaction('rw', [db.jobs, db.evaluations, db.matches], async () => {
    await db.evaluations.filter((e) => e.key.endsWith(`::${jobId}`)).delete();
    await db.matches.where('jobId').equals(jobId).delete();
    await db.jobs.delete(jobId);
  });
}

/** Removes every job with its analysis results and matches. People are kept. */
export async function removeAllJobs(db: XrayDatabase): Promise<void> {
  await db.transaction('rw', [db.jobs, db.evaluations, db.matches], async () => {
    await db.evaluations.clear();
    await db.matches.clear();
    await db.jobs.clear();
  });
}
