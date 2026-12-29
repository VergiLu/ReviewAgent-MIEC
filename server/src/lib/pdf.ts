import type { ExtractedPage, PdfExtractionContract } from '@review-agent/shared';
import type {
  PdfJsLoadingTask,
  PdfJsTextContent,
  PdfJsTextItem,
} from 'pdfjs-dist/legacy/build/pdf.mjs';

interface PdfJsModule {
  getDocument(source: Record<string, unknown>): PdfJsLoadingTask;
}

let cachedPdfJs: PdfJsModule | undefined;

/**
 * Loads the ESM-only pdfjs-dist legacy build with a native dynamic import that
 * TypeScript cannot rewrite to require() when targeting CommonJS.
 * Under Jest, `NODE_OPTIONS=--experimental-vm-modules` enables this native import.
 */
async function loadPdfJs(): Promise<PdfJsModule> {
  if (!cachedPdfJs) {
    const nativeImport = new Function('specifier', 'return import(specifier)') as (
      specifier: string,
    ) => Promise<PdfJsModule>;
    cachedPdfJs = await nativeImport('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return cachedPdfJs;
}

/** Collapses pdfjs text items into normalized plain text while keeping paragraph breaks. */
function cleanPageText(items: PdfJsTextItem[]): string {
  let output = '';
  for (const item of items) {
    if (!item || typeof item.str !== 'string') {
      continue;
    }
    output += item.str;
    output += item.hasEOL === true ? '\n' : ' ';
  }

  return output
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts text page by page via `pdfjs-dist/legacy/build/pdf.mjs`.
 * Iterating `pageNumber = 1..numPages` yields strictly 1-based page numbers (FIX-5),
 * avoiding pdf-parse's merged full-text output and 0-based page offset pitfalls.
 */
export async function extractPages(buffer: Uint8Array): Promise<ExtractedPage[]> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('PDF buffer is empty');
  }

  const pdfjs = await loadPdfJs();
  // Copy into a fresh ArrayBuffer-backed view: pdfjs may detach the input buffer.
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  });

  let document: Awaited<typeof loadingTask.promise> | undefined;
  try {
    document = await loadingTask.promise;
    const pages: ExtractedPage[] = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content: PdfJsTextContent = await page.getTextContent();
      const text = cleanPageText(content.items);
      pages.push({ page: pageNumber, text, charCount: text.length });
      page.cleanup?.();
    }

    return pages;
  } finally {
    try {
      await document?.destroy?.();
    } catch {
      // Best-effort cleanup only.
    }
    try {
      await loadingTask.destroy?.();
    } catch {
      // Best-effort cleanup only.
    }
  }
}

export const pdfExtraction: PdfExtractionContract = { extractPages };
