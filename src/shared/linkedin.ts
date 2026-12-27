/**
 * LinkedIn profile URL validation, normalization and extraction.
 * Only public profile URLs of the form linkedin.com/in/<slug> are accepted.
 */

const LINKEDIN_HOST = /^(?:www\.|[a-z]{2,3}\.)?linkedin\.com$/i;
const SLUG = /^[\p{L}\p{N}_-]{2,100}$/u;

export type ProfileUrlResult =
  { ok: true; slug: string; url: string } | { ok: false; reason: string; input: string };

export function parseLinkedInProfileUrl(raw: string): ProfileUrlResult {
  const input = raw.trim();
  if (!input) return { ok: false, reason: 'Empty value', input };

  const withProtocol = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { ok: false, reason: 'Not a valid URL', input };
  }
  if (!LINKEDIN_HOST.test(parsed.hostname)) {
    return { ok: false, reason: 'Not a LinkedIn URL', input };
  }
  const match = /^\/in\/([^/]+)/i.exec(parsed.pathname);
  if (!match) {
    return { ok: false, reason: 'Not a LinkedIn profile URL (expected /in/<name>)', input };
  }

  let slug: string;
  try {
    slug = decodeURIComponent(match[1]).toLowerCase();
  } catch {
    return { ok: false, reason: 'Malformed profile address', input };
  }
  if (!SLUG.test(slug)) {
    return { ok: false, reason: 'Invalid profile name in URL', input };
  }
  return { ok: true, slug, url: `https://www.linkedin.com/in/${encodeURIComponent(slug)}/` };
}

/** Matches LinkedIn profile URLs anywhere in free text. Trailing punctuation is excluded. */
const URL_IN_TEXT = /(?:https?:\/\/)?(?:www\.|[a-z]{2,3}\.)?linkedin\.com\/in\/[^\s"'<>,;()[\]]+/gi;

export interface ExtractedUrls {
  /** Normalized, unique profile URLs. */
  valid: { slug: string; url: string; raw: string }[];
  invalid: { raw: string; reason: string }[];
}

export function extractLinkedInUrls(text: string): ExtractedUrls {
  const valid: ExtractedUrls['valid'] = [];
  const invalid: ExtractedUrls['invalid'] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const raw = match[0].replace(/[.:]+$/, '');
    const result = parseLinkedInProfileUrl(raw);
    if (!result.ok) {
      invalid.push({ raw, reason: result.reason });
      continue;
    }
    if (seen.has(result.url)) continue;
    seen.add(result.url);
    valid.push({ slug: result.slug, url: result.url, raw });
  }
  return { valid, invalid };
}

export function profileKey(userId: string, slug: string): string {
  return `${userId}::${slug}`;
}

export function pairKey(userId: string, slug: string, jobId: string): string {
  return `${userId}::${slug}::${jobId}`;
}
