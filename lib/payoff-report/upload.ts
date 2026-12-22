/**
 * Validation of an uploaded payoff-report file before it is sent anywhere.
 * Kept free of Next.js imports so it can be tested directly.
 */

/** Below Vercel's 4.5 MB request-body limit, with room for the form overhead. */
export const MAX_PAYOFF_PDF_BYTES = 4 * 1024 * 1024;

export type PayoffUploadError = "missing-file" | "empty" | "too-large" | "not-pdf";

export type PayoffUploadResult =
  | { ok: true; pdf: Uint8Array; fileName: string }
  | { ok: false; error: PayoffUploadError };

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** Checks the bytes, not the name or declared type, which the client controls. */
export function isPdf(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((byte, index) => bytes[index] === byte);
}

/** Browsers sometimes supply an empty or generic MIME type for a PDF.
 * A file the browser already reports as application/pdf may have any name
 * (banks and phones often save reports without the .pdf ending); with a
 * generic type the name must end in .pdf. The signature and document parser
 * are still mandatory on the server.
 *
 * Used in the browser as is: Hebrew files often carry invisible direction
 * marks or a colon in their name, and the name is never sent anywhere. */
export function isPdfFile(file: File): boolean {
  const type = file.type.toLowerCase();
  if (!["", "application/pdf", "application/octet-stream"].includes(type)) return false;
  // A direction mark after the ending must not hide it.
  const name = file.name.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  if (!name) return true;
  return type === "application/pdf" || /\.pdf$/i.test(name);
}

/** Enforce the multipart limit even without a trustworthy Content-Length. */
export async function readBoundedForm(request: Request): Promise<FormData | null> {
  const limit = MAX_PAYOFF_PDF_BYTES + 64 * 1024;
  const type = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data\s*;/i.test(type)) throw Error("invalid form");
  if (Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  return new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
}

/** Our own page always uploads as "report.pdf"; anything path-like or
 * visually reversed comes from another client and is refused. */
function hasMisleadingName(file: File): boolean {
  return /[\\/:\p{Cc}\u202a-\u202e\u2066-\u2069]|%(?:2f|5c|00)/iu.test(file.name.trim());
}

export async function readPayoffUpload(form: FormData): Promise<PayoffUploadResult> {
  if (form.getAll("file").length !== 1) return { ok: false, error: "missing-file" };
  const file = form.get("file");
  if (!(file instanceof Blob)) return { ok: false, error: "missing-file" };
  if (file.size === 0) return { ok: false, error: "empty" };
  if (file.size > MAX_PAYOFF_PDF_BYTES) return { ok: false, error: "too-large" };
  if (file instanceof File && (hasMisleadingName(file) || !isPdfFile(file))) return { ok: false, error: "not-pdf" };
  const pdf = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(pdf)) return { ok: false, error: "not-pdf" };
  const name = file instanceof File && file.name.trim() !== "" ? file.name : "report.pdf";
  return { ok: true, pdf, fileName: name.slice(0, 200) };
}
