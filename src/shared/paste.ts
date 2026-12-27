import { extractLinkedInUrls } from './linkedin';

export interface CaptureBlock {
  /** Normalized profile URLs found in the block. */
  urls: { slug: string; url: string }[];
  /** Rejected LinkedIn-looking URLs, with the reason. */
  invalid: { raw: string; reason: string }[];
  /** Non-URL text in the block; saved as evidence for the profile(s) or the person. */
  snippet?: string;
}

/**
 * Splits pasted text into blocks separated by blank lines. A block may be a bare list of
 * profile URLs, or a snippet of text that includes one profile URL. Each block is
 * processed independently, so a pasted list of URLs saves them all in one operation.
 */
export function splitCaptureBlocks(text: string): CaptureBlock[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .map((block) => {
      const { valid, invalid } = extractLinkedInUrls(block);
      const remainder = block
        .replace(/(?:https?:\/\/)?(?:www\.|[a-z]{2,3}\.)?linkedin\.com\/in\/\S+/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        urls: valid.map(({ slug, url }) => ({ slug, url })),
        invalid,
        snippet: remainder.length > 0 ? remainder : undefined,
      };
    })
    .filter((block) => block.urls.length > 0 || block.invalid.length > 0 || block.snippet);
}
