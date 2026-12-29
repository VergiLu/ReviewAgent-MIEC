// Keep a native dynamic import in the CommonJS server. Each Jest VM must load its own module.
module.exports = () => import('pdfjs-dist/legacy/build/pdf.mjs');
