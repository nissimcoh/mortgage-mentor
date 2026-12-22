import { describe, expect, it } from "vitest";
import { MAX_PAYOFF_PDF_BYTES, isPdf, isPdfFile, readPayoffUpload } from "../upload";

function form(file?: Blob) {
  const data = new FormData();
  if (file) data.set("file", file);
  return data;
}

const pdfBytes = new TextEncoder().encode("%PDF-1.7\nfictional");

describe("readPayoffUpload", () => {
  it("accepts a PDF and keeps its name", async () => {
    const result = await readPayoffUpload(form(new File([pdfBytes], "דוח.pdf")));
    expect(result).toEqual({ ok: true, pdf: pdfBytes, fileName: "דוח.pdf" });
  });

  it("judges by content, not by name or declared type", async () => {
    const disguised = new File(["<html>"], "report.pdf", { type: "application/pdf" });
    expect(await readPayoffUpload(form(disguised))).toEqual({ ok: false, error: "not-pdf" });
    const unnamed = await readPayoffUpload(form(new File([pdfBytes], " ")));
    expect(unnamed.ok && unnamed.fileName).toBe("report.pdf");
  });

  it("rejects missing, empty and oversized files", async () => {
    expect(await readPayoffUpload(form())).toEqual({ ok: false, error: "missing-file" });
    expect(await readPayoffUpload(form(new File([], "a.pdf")))).toEqual({
      ok: false,
      error: "empty",
    });
    const big = new Uint8Array(MAX_PAYOFF_PDF_BYTES + 1);
    big.set(pdfBytes);
    expect(await readPayoffUpload(form(new File([big], "a.pdf")))).toEqual({
      ok: false,
      error: "too-large",
    });
  });
});

describe("isPdf", () => {
  it("checks the %PDF- header", () => {
    expect(isPdf(pdfBytes)).toBe(true);
    expect(isPdf(new TextEncoder().encode("%PD"))).toBe(false);
  });
});

it.each(["../loan.pdf", "folder\\loan.pdf", "loan.pdf.exe", "loan%2fanswer.pdf", "a\u202epdf.pdf"])(
  "rejects a misleading file name %s even with PDF magic", async name => {
    expect(await readPayoffUpload(form(new File([pdfBytes], name)))).toEqual({ ok: false, error: "not-pdf" });
  },
);

it("rejects conflicting MIME and multiple files in one request", async () => {
  const data = form(new File([pdfBytes], "loan.pdf", { type: "text/plain" }));
  expect(await readPayoffUpload(data)).toEqual({ ok: false, error: "not-pdf" });
  data.append("file", new File([pdfBytes], "other.pdf"));
  expect((await readPayoffUpload(data)).ok).toBe(false);
});

describe("isPdfFile", () => {
  it("accepts a file the browser reports as a PDF even without the .pdf ending", () => {
    expect(isPdfFile(new File([pdfBytes], "דוח יתרות לסילוק", { type: "application/pdf" }))).toBe(true);
    expect(isPdfFile(new File([pdfBytes], "report.PDF", { type: "application/pdf" }))).toBe(true);
  });

  it("still needs the .pdf ending when the type is generic", () => {
    expect(isPdfFile(new File([pdfBytes], "report"))).toBe(false);
    expect(isPdfFile(new File([pdfBytes], "report", { type: "application/octet-stream" }))).toBe(false);
    expect(isPdfFile(new File([pdfBytes], "report.pdf", { type: "application/octet-stream" }))).toBe(true);
  });

  it("accepts names real banks and phones produce: direction marks, a time, a slash saved by macOS", () => {
    for (const name of ["\u202bדוח יתרות\u202c.pdf", "דוח 10:30.pdf", "דוח 01:11:2026.pdf", "דוח.pdf\u200f"]) {
      expect(isPdfFile(new File([pdfBytes], name, { type: "application/pdf" }))).toBe(true);
      expect(isPdfFile(new File([pdfBytes], name))).toBe(true);
    }
  });

  it("still rejects other types", () => {
    expect(isPdfFile(new File([pdfBytes], "loan.pdf", { type: "text/plain" }))).toBe(false);
  });
});
