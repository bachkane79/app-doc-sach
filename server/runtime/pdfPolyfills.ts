import { DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
// PDF.js uses these while loading in Node, even for text-only extraction.
const runtime = globalThis as unknown as Record<string,unknown>;
runtime.DOMMatrix ??= DOMMatrix;
runtime.ImageData ??= ImageData;
runtime.Path2D ??= Path2D;
