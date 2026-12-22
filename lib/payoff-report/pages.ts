import { extractText, getDocumentProxy } from "unpdf";

/**
 * Drops the pages of a payoff report that cannot hold loan figures before it
 * is sent to the model. Most of a report is boilerplate the bank attaches to
 * every customer (Q&A, fee explanations, notice forms), and the model is
 * billed per page. Bank-neutral on purpose: a page is kept unless it has
 * almost no money amounts in its text layer, so an explanatory page with
 * worked examples may stay but a page with figures is never dropped.
 *
 * Server-only. Scans remain eligible for visual extraction. A document
 * that cannot be opened must never be sent to the provider.
 */

/** Pages with fewer amounts than this are boilerplate. Data pages have 15+. */
export const MIN_AMOUNTS_PER_DATA_PAGE = 5;

const AMOUNT = /\d{1,3}(?:,\d{3})*\.\d{2}/g;

export function countAmounts(text: string): number {
  return text.match(AMOUNT)?.length ?? 0;
}

/**
 * 0-based pages to send, or null to send the document as it is (no usable
 * text layer, nothing to drop, or nothing that looks like data).
 */
export function selectDataPages(pageTexts: readonly string[]): number[] | null {
  const counts = pageTexts.map(countAmounts);
  if (!counts.some((count) => count >= MIN_AMOUNTS_PER_DATA_PAGE)) return null;
  // A page with no text at all may be a scanned image holding figures, so it
  // stays: only a page whose text is readable can be judged as boilerplate.
  const keep = counts.flatMap((count, index) =>
    count >= MIN_AMOUNTS_PER_DATA_PAGE || pageTexts[index].trim() === "" ? [index] : []);
  if (keep.length === pageTexts.length) return null;
  return keep;
}

export interface TrimmedPdf {
  pdf: Uint8Array;
  totalPages: number | null;
  /** 0-based pages kept; null when the whole document is sent. */
  keptPages: number[] | null;
  scanned?: boolean;
}

export async function trimPayoffPdf(pdf: Uint8Array): Promise<TrimmedPdf> {
  try {
    // pdf.js may transfer the buffer it is given and rejects Node Buffers,
    // so hand it a plain Uint8Array copy.
    const document = await getDocumentProxy(new Uint8Array(pdf), { verbosity: 0 });
    const totalPages = document.numPages;
    let keep: number[] | null;
    try {
      if (totalPages < 1 || totalPages > 100) return { pdf, totalPages, keptPages: null };
      const { text } = await extractText(document, { mergePages: false });
      if (text.every(page => !page.trim())) return { pdf, totalPages, keptPages: null, scanned: true };
      keep = selectDataPages(text);
    } finally {
      await document.loadingTask.destroy();
    }
    if (keep === null) return { pdf, totalPages, keptPages: null };

    // The document opened, so trimming is only a saving from here on: if it
    // can't be done, the whole report is sent rather than refused.
    try {
      const { PDFDocument } = await import("pdf-lib");
      const source = await PDFDocument.load(pdf, { ignoreEncryption: true });
      // pdf-lib copies protected pages without decrypting them, which leaves
      // unreadable pages. Banks do lock reports against editing.
      if (source.isEncrypted) return { pdf, totalPages, keptPages: null };
      const trimmed = await PDFDocument.create();
      for (const page of await trimmed.copyPages(source, keep)) trimmed.addPage(page);
      return { pdf: await trimmed.save(), totalPages, keptPages: keep };
    } catch {
      return { pdf, totalPages, keptPages: null };
    }
  } catch {
    return { pdf, totalPages: null, keptPages: null };
  }
}
