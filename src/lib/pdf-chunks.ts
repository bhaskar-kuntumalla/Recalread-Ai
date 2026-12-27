// Server-only: splitting a validated PDF into page-range chunks for OCR.
// Each chunk is a standalone PDF with local pages 1..N. The original page range is kept
// separately in the database, so merged text and citations always use original page numbers.
import { PDFDocument } from "pdf-lib";

export const OCR_CHUNK_PAGES = 10;

export type ChunkRange = { chunkIndex: number; startPage: number; endPage: number };

/** Splits [1..pageCount] into contiguous ranges of at most `size` pages. Never drops a page. */
export function computeChunkRanges(pageCount: number, size: number = OCR_CHUNK_PAGES): ChunkRange[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error("invalid page count");
  if (!Number.isInteger(size) || size < 1) throw new Error("invalid chunk size");
  const ranges: ChunkRange[] = [];
  for (let start = 1, index = 0; start <= pageCount; start += size, index++) {
    ranges.push({
      chunkIndex: index,
      startPage: start,
      endPage: Math.min(start + size - 1, pageCount),
    });
  }
  return ranges;
}

/** Builds a standalone PDF containing only the pages in [startPage, endPage] (1-based, inclusive). */
export async function extractPdfPageRange(
  bytes: Uint8Array,
  startPage: number,
  endPage: number
): Promise<Uint8Array> {
  const source = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  const total = source.getPageCount();
  if (startPage < 1 || endPage > total || startPage > endPage) {
    throw new Error("page range outside document");
  }
  const target = await PDFDocument.create();
  const indices: number[] = [];
  for (let p = startPage; p <= endPage; p++) indices.push(p - 1);
  const copied = await target.copyPages(source, indices);
  for (const page of copied) target.addPage(page);
  return target.save({ useObjectStreams: true });
}
