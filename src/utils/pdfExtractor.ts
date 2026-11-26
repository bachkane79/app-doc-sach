import type * as pdfjsLibTypes from "pdfjs-dist";
import {
  loadPdfJsLib,
  getPdfJsWorkerSources,
  configurePdfJsWorker,
  loadPdfDocumentWithWorkerFallback,
  cleanAndSplitPdfFilename,
  inferBookCategoryFromText,
  renderPdfPageToBase64Jpeg,
  extractPdfMetadataAndCover,
  recognizePdfMetadataWithAI,
  extractStructuredPdf,
  extractCleanPageText,
  inspectSinglePdfPageDiagnostic,
} from "./pdfStructuredExtractor";
import type {
  PdfQuickMetadataResult,
  StructuredExtractionResult,
  ExtractionProgressCallback,
  PageDiagnosticData,
} from "./pdfStructuredExtractor";

export type {
  pdfjsLibTypes,
  PdfQuickMetadataResult,
  StructuredExtractionResult,
  ExtractionProgressCallback,
  PageDiagnosticData,
};

export {
  loadPdfJsLib,
  getPdfJsWorkerSources,
  configurePdfJsWorker,
  loadPdfDocumentWithWorkerFallback,
  cleanAndSplitPdfFilename,
  inferBookCategoryFromText,
  renderPdfPageToBase64Jpeg,
  extractPdfMetadataAndCover,
  recognizePdfMetadataWithAI,
  extractStructuredPdf,
  extractCleanPageText,
  inspectSinglePdfPageDiagnostic,
};
