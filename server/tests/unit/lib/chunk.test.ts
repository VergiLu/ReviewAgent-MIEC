import type { ExtractedPage } from '@review-agent/shared';
import { chunkPages, countTokens, tokenizeWithOffsets } from '../../../src/lib/chunk';

function makePage(page: number, text: string): ExtractedPage {
  return { page, text, charCount: text.length };
}

function makeWords(count: number): string {
  return Array.from({ length: count }, (_, index) => `word${index}`).join(' ');
}

describe('tokenizer', () => {
  it('counts Latin words/numbers, CJK characters and symbols deterministically', () => {
    expect(countTokens('Hello, world!')).toBe(4);
    expect(countTokens('数据库系统')).toBe(5);
    expect(tokenizeWithOffsets('ab cd')[0]).toEqual({ value: 'ab', start: 0, end: 2 });
  });
});

describe('chunkPages', () => {
  it('keeps short pages as one chunk and skips blank pages under 20 characters', () => {
    const pages = [
      makePage(1, 'Short page text about joins.'),
      makePage(2, 'tiny'),
      makePage(3, 'A reasonably long page about normalization and functional dependencies.'),
    ];

    const chunks = chunkPages(pages, 'mat_1');

    expect(chunks.map((chunk) => chunk.page)).toEqual([1, 3]);
    expect(chunks[0]).toMatchObject({
      materialId: 'mat_1',
      page: 1,
      chunkIndex: 0,
      text: 'Short page text about joins.',
    });
    expect(chunks[0]?.tokenCount).toBe(countTokens(chunks[0]?.text ?? ''));
    expect(chunks[1]?.chunkIndex).toBe(0);
  });

  it('splits a long page into 500-800 token chunks with at least 100 tokens of overlap', () => {
    const page = makePage(1, makeWords(1700));

    const chunks = chunkPages([page], 'mat_1');

    expect(chunks).toHaveLength(3);
    for (const chunk of chunks) {
      expect(chunk.page).toBe(1);
      expect(chunk.tokenCount).toBeGreaterThanOrEqual(500);
      expect(chunk.tokenCount).toBeLessThanOrEqual(800);
      expect(chunk.materialId).toBe('mat_1');
    }
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual([0, 1, 2]);

    for (let index = 0; index < chunks.length - 1; index += 1) {
      const previousTokens = chunks[index].text.split(' ');
      const nextTokens = chunks[index + 1].text.split(' ');
      const overlapStart = previousTokens.indexOf(nextTokens[0]);
      expect(overlapStart).toBeGreaterThanOrEqual(0);
      const overlapLength = previousTokens.length - overlapStart;
      expect(overlapLength).toBeGreaterThanOrEqual(100);
      expect(nextTokens.slice(0, overlapLength)).toEqual(previousTokens.slice(overlapStart));
    }
  });

  it('never merges chunks across page boundaries and resets chunkIndex per page', () => {
    const pages = [makePage(1, makeWords(900)), makePage(2, makeWords(900))];

    const chunks = chunkPages(pages, 'mat_2');

    const pageOneChunks = chunks.filter((chunk) => chunk.page === 1);
    const pageTwoChunks = chunks.filter((chunk) => chunk.page === 2);
    expect(pageOneChunks.map((chunk) => chunk.chunkIndex)).toEqual([0, 1]);
    expect(pageTwoChunks.map((chunk) => chunk.chunkIndex)).toEqual([0, 1]);
    for (const chunk of chunks) {
      expect(chunk.text.startsWith('word')).toBe(true);
      expect(chunk.tokenCount).toBeGreaterThanOrEqual(500);
      expect(chunk.tokenCount).toBeLessThanOrEqual(800);
    }
  });

  it('rejects invalid page numbers and invalid chunking options', () => {
    expect(() => chunkPages([makePage(0, 'some text long enough to pass')], 'm')).toThrow(
      /1-based/,
    );
    expect(() =>
      chunkPages([makePage(1, 'some text long enough to pass')], 'm', { maxTokens: 0 }),
    ).toThrow(/Invalid chunking options/);
    expect(() =>
      chunkPages([makePage(1, 'some text long enough to pass')], 'm', {
        maxTokens: 800,
        overlapTokens: 800,
      }),
    ).toThrow(/Invalid chunking options/);
  });
});
