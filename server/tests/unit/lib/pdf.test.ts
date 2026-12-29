import fs from 'node:fs';
import path from 'node:path';
import { extractPages } from '../../../src/lib/pdf';

const SEED_DIR = path.resolve(__dirname, '../../../../seed');

describe('pdfjs-dist extraction (1-based pages)', () => {
  it('extracts all 6 pages of demo-course-1.pdf with strictly 1-based page numbers', async () => {
    const buffer = fs.readFileSync(path.join(SEED_DIR, 'demo-course-1.pdf'));

    const pages = await extractPages(new Uint8Array(buffer));

    expect(pages.map((page) => page.page)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pages[0].text).toContain('Relational Model and SQL Joins');
    expect(pages[1].text).toContain('Normalization and Functional Dependencies');
    expect(pages[5].text).toContain('Distributed Databases and the CAP Theorem');
    for (const page of pages) {
      expect(page.charCount).toBe(page.text.length);
      expect(page.charCount).toBeGreaterThan(100);
    }
  });

  it('extracts demo-course-2.pdf page 1 correctly', async () => {
    const buffer = fs.readFileSync(path.join(SEED_DIR, 'demo-course-2.pdf'));

    const pages = await extractPages(new Uint8Array(buffer));

    expect(pages).toHaveLength(6);
    expect(pages[0].page).toBe(1);
    expect(pages[0].text).toContain('Processes and Threads');
  });

  it('rejects an empty buffer', async () => {
    await expect(extractPages(new Uint8Array())).rejects.toThrow(/empty/i);
  });
});
