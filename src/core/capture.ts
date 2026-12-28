import type { QualificationAnalyzer } from '../shared/analyzers';
import { hasCareerSignal } from '../shared/career-match';
import { checkLocation } from '../shared/location';
import { nameMatches } from '../shared/name-match';
import { splitCaptureBlocks, type CaptureBlock } from '../shared/paste';
import type { ProfileSource } from '../shared/types';
import type { XrayDatabase } from './database';
import {
  addProfileSnippet,
  analyzePerson,
  saveEvidence,
  saveProfileUrl,
  type AnalysisSummary,
} from './repository';

export interface CaptureSummary {
  saved: number;
  duplicates: number;
  invalid: { raw: string; reason: string }[];
  /** Results rejected because they name a location outside the United States. */
  rejectedLocation: { url: string; country?: string }[];
  /** Results rejected because their text does not contain the person's name. */
  rejectedName: { url: string }[];
  /** Results rejected because they show no professional role, employer or experience. */
  rejectedCareer: { url: string }[];
  snippetsAdded: number;
  evidenceSaved: number;
  analysis: AnalysisSummary;
}

const urlsOf = (block: CaptureBlock): string[] =>
  block.urls.length ? block.urls.map((u) => u.url) : [''];

/**
 * Processes captured text for one person: checks location and name, saves profile URLs,
 * attaches snippets to their profiles, stores URL-less text as evidence, then runs the
 * analysis automatically. Used by the context menu, the paste box, the per-result button
 * and the page collector.
 */
export async function captureText(
  db: XrayDatabase,
  userId: string,
  text: string,
  analyzer: QualificationAnalyzer,
  source: ProfileSource,
): Promise<CaptureSummary> {
  const person = await db.people.get(userId);
  const summary: CaptureSummary = {
    saved: 0,
    duplicates: 0,
    invalid: [],
    rejectedLocation: [],
    rejectedName: [],
    rejectedCareer: [],
    snippetsAdded: 0,
    evidenceSaved: 0,
    analysis: { evaluated: 0, reused: 0, matchesAdded: 0, careerMismatch: 0, errors: [] },
  };

  for (const block of splitCaptureBlocks(text)) {
    for (const invalid of block.invalid) summary.invalid.push(invalid);

    const location = checkLocation(block.snippet ?? '');
    if (location.status === 'other') {
      for (const url of urlsOf(block))
        summary.rejectedLocation.push({ url, country: location.country });
      continue;
    }

    // The name check applies to result text (a snippet). A bare link the user pasted or
    // right-clicked is an explicit choice, so it is not checked.
    if (person && block.snippet && block.urls.length > 0) {
      const checked = [...block.urls.map((u) => u.url), block.snippet].join(' ');
      if (!nameMatches(person.fullName, checked)) {
        for (const { url } of block.urls) summary.rejectedName.push({ url });
        continue;
      }
    }

    // Same rule as the name check: applies to result text, not to a bare link the user chose.
    if (block.snippet && block.urls.length > 0 && !hasCareerSignal(block.snippet)) {
      for (const { url } of block.urls) summary.rejectedCareer.push({ url });
      continue;
    }

    const locationStatus = location.status === 'us' ? 'us' : 'unknown';
    for (const { url, slug } of block.urls) {
      const result = await saveProfileUrl(db, userId, url, source, locationStatus);
      if (result.status === 'saved') summary.saved++;
      else if (result.status === 'duplicate') summary.duplicates++;
      if (result.status !== 'invalid' && block.snippet) {
        if (await addProfileSnippet(db, userId, slug, block.snippet)) summary.snippetsAdded++;
      }
    }

    if (block.urls.length === 0 && block.invalid.length === 0 && block.snippet) {
      if (await saveEvidence(db, userId, block.snippet)) summary.evidenceSaved++;
    }
  }

  summary.analysis = await analyzePerson(db, userId, analyzer);
  return summary;
}

export function describeCapture(summary: CaptureSummary): string {
  const parts = [
    `${summary.saved} saved`,
    `${summary.duplicates} duplicate${summary.duplicates === 1 ? '' : 's'}`,
  ];
  if (summary.invalid.length) parts.push(`${summary.invalid.length} invalid`);
  if (summary.rejectedLocation.length) {
    parts.push(`${summary.rejectedLocation.length} rejected (not United States)`);
  }
  if (summary.rejectedCareer.length) {
    parts.push(`${summary.rejectedCareer.length} rejected (no professional career shown)`);
  }
  if (summary.rejectedName.length) {
    parts.push(`${summary.rejectedName.length} rejected (name not in result)`);
  }
  if (summary.snippetsAdded || summary.evidenceSaved) {
    parts.push(`${summary.snippetsAdded + summary.evidenceSaved} evidence item(s)`);
  }
  parts.push(`${summary.analysis.matchesAdded} new job match(es)`);
  if (summary.analysis.careerMismatch) {
    parts.push(`${summary.analysis.careerMismatch} job(s) skipped (no career overlap)`);
  }
  if (summary.analysis.errors.length) {
    parts.push(`${summary.analysis.errors.length} analysis error(s)`);
  }
  return parts.join(', ');
}
