import type { PayoffReportFile } from "./types";

type ReadResult =
  | { ok: true; file: PayoffReportFile; issues: unknown[] }
  | { ok: false; error: string };

/** XHR exposes actual transfer progress. The subsequent analysis has no ETA. */
export function readReport(source: File, signal: AbortSignal, progress: (percent: number) => void): Promise<ReadResult> {
  return new Promise<ReadResult>((resolve) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const fail = () => resolve({ ok: false, error: xhr.status === 413 ? "too-large" : "generic" });
    if (signal.aborted) return fail();
    xhr.open("POST", "/api/payoff-report");
    xhr.responseType = "json";
    // Longer than the server's own limit, so its error arrives first.
    xhr.timeout = 130_000;
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) progress(Math.floor(100 * event.loaded / event.total));
    };
    xhr.upload.onload = () => progress(100);
    xhr.onabort = xhr.onerror = xhr.ontimeout = fail;
    xhr.onload = () => {
      const data = xhr.response;
      if (data?.ok === true && Array.isArray(data.file?.loans) && Array.isArray(data.issues)) resolve(data);
      else if (typeof data?.error === "string") resolve({ ok: false, error: data.error });
      else fail();
    };
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    const body = new FormData();
    // Keep potentially identifying filenames in this browser only.
    body.set("file", source, "report.pdf");
    xhr.send(body);
  }).catch(() => ({ ok: false, error: "generic" }));
}
