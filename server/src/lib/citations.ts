import type { Citation, CitationCheckResult, CitationVerifierContract } from '@review-agent/shared';

const BRACKET_CITATION_PATTERN = /\[(\d+)\]/g;

/** Returns the unique `[n]` citation indices referenced in an answer, sorted ascending. */
export function extractCitationIndices(answer: string): number[] {
  const indices = new Set<number>();
  BRACKET_CITATION_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BRACKET_CITATION_PATTERN.exec(answer)) !== null) {
    const value = Number(match[1]);
    if (Number.isInteger(value)) {
      indices.add(value);
    }
  }
  return [...indices].sort((a, b) => a - b);
}

/**
 * Citation guardrail (contract §5.3):
 * - every `[n]` referenced in the answer must have a matching citation entry;
 * - every citation must reference a known material and a 1-based page within its pageCount.
 */
export function verifyCitations(
  answer: string,
  citations: Citation[],
  maxPageByMaterial: Record<string, number>,
): CitationCheckResult {
  const errors: string[] = [];
  const citationIndices = new Set(citations.map((citation) => citation.index));
  const referencedIndices = extractCitationIndices(answer);
  const invalidIndices = referencedIndices.filter((index) => !citationIndices.has(index));
  const outOfBoundsCitations: Citation[] = [];

  for (const citation of citations) {
    const maxPage = maxPageByMaterial[citation.materialId];
    if (maxPage === undefined) {
      outOfBoundsCitations.push(citation);
      errors.push(`Citation [${citation.index}] references an unknown material`);
      continue;
    }
    if (!Number.isInteger(citation.page) || citation.page < 1 || citation.page > maxPage) {
      outOfBoundsCitations.push(citation);
      errors.push(`Citation [${citation.index}] page ${citation.page} is outside 1..${maxPage}`);
    }
  }

  for (const index of invalidIndices) {
    errors.push(`Answer references [${index}] but no matching citation was provided`);
  }

  return {
    valid: invalidIndices.length === 0 && outOfBoundsCitations.length === 0,
    invalidIndices,
    outOfBoundsCitations,
    errors,
  };
}

export const citationVerifier: CitationVerifierContract = { verifyCitations };
