import type { Citation } from '@review-agent/shared';
import { extractCitationIndices, verifyCitations } from '../../../src/lib/citations';

const validCitations: Citation[] = [
  { index: 1, materialId: 'mat_1', page: 1, snippet: 'First snippet' },
  { index: 2, materialId: 'mat_1', page: 6, snippet: 'Second snippet' },
];
const maxPages = { mat_1: 6 };

describe('extractCitationIndices', () => {
  it('extracts unique bracket citation indices in sorted order', () => {
    expect(extractCitationIndices('Answer with [2] and [1], repeated [2], and [1].')).toEqual([
      1, 2,
    ]);
    expect(extractCitationIndices('No citations here.')).toEqual([]);
  });
});

describe('verifyCitations', () => {
  it('accepts an answer whose citations are in scope and all referenced indices exist', () => {
    const result = verifyCitations(
      'ACID means [1] and recovery uses WAL [2].',
      validCitations,
      maxPages,
    );
    expect(result).toEqual({
      valid: true,
      invalidIndices: [],
      outOfBoundsCitations: [],
      errors: [],
    });
  });

  it('flags bracketed indices that have no matching citation entry', () => {
    const result = verifyCitations('See [1] and [3].', validCitations, maxPages);
    expect(result.valid).toBe(false);
    expect(result.invalidIndices).toEqual([3]);
    expect(result.errors.some((message) => message.includes('[3]'))).toBe(true);
  });

  it('flags citations outside 1..pageCount and citations to unknown materials', () => {
    const citations: Citation[] = [
      { index: 1, materialId: 'mat_1', page: 0, snippet: 'zero page' },
      { index: 2, materialId: 'mat_1', page: 7, snippet: 'too far' },
      { index: 3, materialId: 'mat_unknown', page: 1, snippet: 'unknown material' },
    ];

    const result = verifyCitations('Answer [1][2][3]', citations, maxPages);

    expect(result.valid).toBe(false);
    expect(result.outOfBoundsCitations).toHaveLength(3);
    expect(result.invalidIndices).toEqual([]);
    expect(result.errors).toHaveLength(3);
  });
});
