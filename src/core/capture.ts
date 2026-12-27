import type { QualificationAnalyzer } from '../shared/analyzers';
import { checkLocation } from '../shared/location';
import { splitCaptureBlocks } from '../shared/paste';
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
  snippetsAdded: number;
  evidenceSaved: number;
  analysis: AnalysisSummary;
}

/**
 * Processes captured text for one person: saves profile URLs, attaches snippets to their
 * profiles, stores URL-less text as evidence, then runs the analysis automatically.
 * Used by the context menu (a link or selected text) and by the paste box.
 */
export async function captureText(
  db: XrayDatabase,
  userId: string,
  text: string,
  analyzer: QualificationAnalyzer,
  source: ProfileSource,
): Promise<CaptureSummary> {
  const summary: CaptureSummary = {
    saved: 0,
    duplicates: 0,
    invalid: [],
    rejectedLocation: [],
    snippetsAdded: 0,
    evidenceSaved: 0,
    analysis: { evaluated: 0, reused: 0, matchesAdded: 0, errors: [] },
  };

  for (const block of splitCaptureBlocks(text)) {
    for (const invalid of block.invalid) summary.invalid.push(invalid);

    const location = checkLocation(block.snippet ?? '');
    if (location.status === 'other') {
      const urls = block.urls.length ? block.urls.map((u) => u.url) : [''];
      for (const url of urls) summary.rejectedLocation.push({ url, country: location.country });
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
  if (summary.snippetsAdded || summary.evidenceSaved) {
    parts.push(`${summary.snippetsAdded + summary.evidenceSaved} evidence item(s)`);
  }
  parts.push(`${summary.analysis.matchesAdded} new job match(es)`);
  if (summary.analysis.errors.length)
    parts.push(`${summary.analysis.errors.length} analysis error(s)`);
  return parts.join(', ');
}
