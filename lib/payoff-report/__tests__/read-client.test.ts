// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { readReport } from "../read-client";

afterEach(() => vi.unstubAllGlobals());

it("reports progress, sends a generic name and cancels an in-flight PDF", async () => {
  const send = vi.fn();
  class Transfer {
    upload = {} as { onprogress?: (event: ProgressEvent) => void };
    open = vi.fn();
    send = send;
    onabort?: () => void;
    abort() { this.onabort?.(); }
  }
  const xhr = new Transfer();
  vi.stubGlobal("XMLHttpRequest", class { constructor() { return xhr; } });
  const abort = new AbortController();
  const progress = vi.fn();
  const result = readReport(new File(["%PDF-"], "personal.pdf"), abort.signal, progress);
  expect(send.mock.calls[0][0].get("file").name).toBe("report.pdf");
  xhr.upload.onprogress?.(new ProgressEvent("progress", { loaded: 7, total: 10, lengthComputable: true }));
  expect(progress).toHaveBeenCalledWith(70);
  abort.abort();
  expect((await result).ok).toBe(false);
});
