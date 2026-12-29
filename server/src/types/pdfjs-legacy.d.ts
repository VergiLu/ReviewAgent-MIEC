declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  export interface PdfJsTextItem {
    str?: string;
    hasEOL?: boolean;
  }

  export interface PdfJsTextContent {
    items: PdfJsTextItem[];
  }

  export interface PdfJsPage {
    getTextContent(): Promise<PdfJsTextContent>;
    cleanup?(): void;
  }

  export interface PdfJsDocument {
    numPages: number;
    getPage(pageNumber: number): Promise<PdfJsPage>;
    destroy?(): Promise<void> | void;
  }

  export interface PdfJsLoadingTask {
    promise: Promise<PdfJsDocument>;
    destroy?(): Promise<void> | void;
  }

  export function getDocument(source: Record<string, unknown>): PdfJsLoadingTask;
}
