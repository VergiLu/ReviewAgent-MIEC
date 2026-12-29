import type {
  ChunkingContract,
  ChunkingOptions,
  ExtractedPage,
  PageChunk,
} from '@review-agent/shared';

export const DEFAULT_CHUNKING_OPTIONS = {
  minTokens: 500,
  maxTokens: 800,
  overlapTokens: 100,
  minPageChars: 20,
} as const;

/**
 * Lightweight deterministic tokenizer used for chunk sizing (no model-specific tokenizer needed).
 * Latin words/numbers count as one token, each CJK character counts as one token, and each
 * remaining non-whitespace symbol counts as one token.
 */
const TOKEN_REGEX = /[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*|[\u3400-\u9fff]|[^\s]/g;

export interface TokenSpan {
  value: string;
  start: number;
  end: number;
}

export function tokenizeWithOffsets(text: string): TokenSpan[] {
  const spans: TokenSpan[] = [];
  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    spans.push({
      value: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return spans;
}

export function countTokens(text: string): number {
  return tokenizeWithOffsets(text).length;
}

/**
 * Splits each page into chunks of at most `maxTokens` tokens (target 500-800) with
 * `overlapTokens` (default 100) overlap between consecutive chunks on the same page.
 * Chunks never cross page boundaries so every chunk keeps a single 1-based `page`.
 * Pages whose cleaned text is shorter than `minPageChars` are skipped (FIX-2 / contract §6.1).
 */
export function chunkPages(
  pages: ExtractedPage[],
  materialId: string,
  options: ChunkingOptions = {},
): PageChunk[] {
  const minTokens = options.minTokens ?? DEFAULT_CHUNKING_OPTIONS.minTokens;
  const maxTokens = options.maxTokens ?? DEFAULT_CHUNKING_OPTIONS.maxTokens;
  const overlapTokens = options.overlapTokens ?? DEFAULT_CHUNKING_OPTIONS.overlapTokens;
  const minPageChars = options.minPageChars ?? DEFAULT_CHUNKING_OPTIONS.minPageChars;

  if (maxTokens <= 0 || minTokens < 0 || minTokens > maxTokens) {
    throw new Error(
      'Invalid chunking options: require 0 <= minTokens <= maxTokens and maxTokens > 0',
    );
  }
  if (overlapTokens < 0 || overlapTokens >= maxTokens) {
    throw new Error('Invalid chunking options: require 0 <= overlapTokens < maxTokens');
  }

  const chunks: PageChunk[] = [];
  const orderedPages = [...pages].sort((a, b) => a.page - b.page);

  for (const page of orderedPages) {
    if (!Number.isInteger(page.page) || page.page < 1) {
      throw new Error(`Invalid page number: ${String(page.page)} (pages are strictly 1-based)`);
    }

    const text = page.text.replace(/\r\n?/g, '\n').trim();
    if (text.length < minPageChars) {
      continue;
    }

    const tokens = tokenizeWithOffsets(text);
    if (tokens.length === 0) {
      continue;
    }

    let chunkIndex = 0;
    let start = 0;

    while (start < tokens.length) {
      const end = Math.min(start + maxTokens, tokens.length);
      const chunkText = text.slice(tokens[start].start, tokens[end - 1].end).trim();

      chunks.push({
        materialId,
        page: page.page,
        chunkIndex,
        text: chunkText,
        tokenCount: end - start,
      });

      if (end >= tokens.length) {
        break;
      }

      // Default stride gives exactly `overlapTokens` tokens of overlap.
      let nextStart = end - overlapTokens;
      // Avoid a final chunk shorter than minTokens by starting it earlier (larger overlap).
      if (tokens.length - nextStart < minTokens) {
        nextStart = Math.max(0, tokens.length - minTokens);
        if (nextStart <= start) {
          nextStart = Math.max(start + 1, end - overlapTokens);
        }
      }

      start = nextStart;
      chunkIndex += 1;
    }
  }

  return chunks;
}

export const chunking: ChunkingContract = { chunkPages };
