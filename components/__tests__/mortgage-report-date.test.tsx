// @vitest-environment jsdom
import { act } from "react";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import he from "@/app/[locale]/dictionaries/he.json";
import { fictionalTwoLoanFile } from "@/lib/payoff-report/__tests__/fixtures";
import { prepareForConfirm, parsePayoffReportFile, simulateExistingMortgage, formatMoney } from "@/lib/payoff-report";
import MyMortgage from "../MyMortgage";
import { button, click, mount, type, unmount } from "./dom-helpers";

const readReport = vi.hoisted(() => vi.fn());
vi.mock("@/lib/payoff-report/read-client", () => ({ readReport }));
const save = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
vi.mock("@/lib/payoff-report/actions", () => ({ saveMyMortgage: save, deleteMyMortgage: remove }));
vi.mock("@/lib/scenarios/comparison-actions", () => ({ loadComparisonPayments: vi.fn() }));
const labels = he.payoffPage;
const market = { boiRatePercent: 3, nominalZeroYieldsPercent: [], realZeroYieldsPercent: [], expectedCpiIndex: [] };
const props = { locale: "he" as const, labels, market, calculatorLabels: he.calculator, comparisonLabels: he.savedComparison, mixes: [] };

function fixture() {
  const parsed = parsePayoffReportFile(fictionalTwoLoanFile(), "report.pdf");
  if (!parsed.ok) throw Error("fixture must parse");
  return prepareForConfirm(parsed.file);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

it("makes one paid read for identical contents selected together and accepts a changed report with the same name", async () => {
  vi.stubGlobal("crypto", webcrypto);
  readReport.mockResolvedValue({ ok: true, file: fixture(), issues: [] });
  await mount(<MyMortgage {...props} initialSaved={null} readingAvailable />);
  expect(document.querySelector("summary")?.textContent).toBe(labels.reportHelpTitle);
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const pdf = (name: string, contents: string) => {
    const file = new File([contents], name, { type: "application/pdf" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode(contents).buffer });
    return file;
  };
  Object.defineProperty(input, "files", { value: [pdf("report.pdf", "123"), pdf("copy.pdf", "123"), pdf("report.pdf", "124")] });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(readReport).toHaveBeenCalledTimes(2));
  });
  expect(document.querySelector('[role="status"]')?.textContent).toContain("כבר ברשימה");
  expect(document.querySelectorAll('li input[type="date"]')).toHaveLength(4);
});

afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  save.mockReset();
  readReport.mockReset();
});

it("requires the missing balance date on upload, retains the other loan, then forecasts both", async () => {
  const report = fixture();
  report.loans[1].asOfDate = null;
  readReport.mockResolvedValue({ ok: true, file: report, issues: [] });
  Element.prototype.scrollIntoView = vi.fn();
  await mount(<MyMortgage {...props} initialSaved={null} readingAvailable />);
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  // Same setup as the duplicate test: Node's crypto and a readable File, so
  // the local digest step behaves the same in every test run.
  vi.stubGlobal("crypto", webcrypto);
  const pdf = new File(["pdf"], "report.pdf", { type: "application/pdf" });
  Object.defineProperty(pdf, "arrayBuffer", { value: async () => new TextEncoder().encode("pdf").buffer });
  Object.defineProperty(input, "files", { value: [pdf] });
  // Reading is async (hashing, fetch); wait for it rather than for one tick.
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  // Reading is async (digest, fetch): let React flush between checks.
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    button(labels.confirmButton);
  });

  expect(button(labels.confirmButton).disabled).toBe(true);
  expect(document.querySelector("#existing-forecast-heading")).toBeNull();
  const fields = document.querySelectorAll<HTMLInputElement>('li input[type="date"]');
  expect(fields[0].value).toBe(report.loans[0].asOfDate);
  expect(fields[1].value).toBe("");
  await type(fields[1], "2026-03-11");
  expect(button(labels.confirmButton).disabled).toBe(false);
  await click(button(labels.confirmButton));
  const corrected = [report.loans[0], { ...report.loans[1], asOfDate: "2026-03-11" }];
  const forecast = simulateExistingMortgage(corrected, market);
  expect(forecast.tracks).toHaveLength(3);
  expect(document.querySelector('[aria-labelledby="existing-forecast-heading"] dd')?.textContent)
    .toBe(formatMoney(forecast.totals.firstMonthPayment, "he"));
  await click(button(labels.editAgain));
  expect(document.querySelectorAll<HTMLInputElement>('li input[type="date"]')[1].value).toBe("2026-03-11");
  expect(readReport).toHaveBeenCalledTimes(1);
});

it("repairs a legacy saved mortgage without a reader, keeps the draft on failure and restores the forecast", async () => {
  const loans = fixture().loans;
  const legacy = { loans: [{ ...loans[0], asOfDate: null }, loans[1]], updatedAt: "2026-06-01T00:00:00Z" };
  save.mockResolvedValueOnce({ ok: false, error: "failed" }).mockResolvedValueOnce({ ok: true, updatedAt: "2026-06-02T00:00:00Z" });
  await mount(<MyMortgage {...props} initialSaved={legacy} readingAvailable={false} />);
  expect(button(labels.repairDateSave).disabled).toBe(true);
  expect(document.querySelector("#existing-forecast-heading")).toBeNull();
  await type(document.querySelector<HTMLInputElement>('input[type="date"]')!, loans[0].asOfDate!);
  await click(button(labels.repairDateSave));
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(labels.saveError);
  await click(button(labels.repairDateSave));
  expect(save).toHaveBeenLastCalledWith(loans, legacy.updatedAt);
  expect(document.querySelector("#existing-forecast-heading")?.textContent).toBe(labels.forecastHeading);
  expect(document.querySelector('input[type="date"]')).toBeNull();
});

it("settles a track without a printed total from its parts, and keeps an incomplete schedule out of forecasts", async () => {
  const loans = fixture().loans;
  loans[1].tracks[0].balance.totalToSettle = null;
  loans[1].reportedTotals.totalToSettle = null;
  await mount(<MyMortgage {...props} initialSaved={{ loans, updatedAt: "2026-06-01" }} readingAvailable />);
  expect(document.body.textContent).not.toContain(labels.compareIncomplete);
  expect(document.querySelector('a[href*="track1Amount"]')).not.toBeNull();
  expect(document.querySelector("#existing-forecast-heading")).not.toBeNull();
  await unmount();
  loans[1].tracks[0].endDate = "2020-01-01";
  await mount(<MyMortgage {...props} initialSaved={{ loans, updatedAt: "2026-06-01" }} readingAvailable />);
  expect(document.body.textContent).toContain(labels.forecastIncomplete);
  expect(document.body.textContent).not.toContain(labels.forecastNextPayment);
});

it("edits the saved mortgage in place, without a report reader", async () => {
  const loans = fixture().loans;
  save.mockResolvedValueOnce({ ok: true, updatedAt: "2026-06-02T00:00:00Z" });
  await mount(<MyMortgage {...props} initialSaved={{ loans, updatedAt: "2026-06-01T00:00:00Z" }} readingAvailable={false} />);
  await click(button(labels.editSaved));
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(document.body.textContent).toContain(labels.savedFileName);
  await click(button(labels.confirmButton));
  await click(button(labels.saveReplaceButton));
  expect(save).toHaveBeenCalledWith(expect.any(Array), "2026-06-01T00:00:00Z");
  expect(document.querySelector("#existing-forecast-heading")).not.toBeNull();
  expect(document.querySelector("#payoff-files-heading")).toBeNull();
});

it("cancels reads still in flight when the page is left", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const signals: AbortSignal[] = [];
  readReport.mockImplementation((_file: File, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise(() => {}); // never answers: the read is still in flight
  });
  await mount(<MyMortgage {...props} initialSaved={null} readingAvailable />);
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const pdf = new File(["pdf"], "report.pdf", { type: "application/pdf" });
  Object.defineProperty(pdf, "arrayBuffer", { value: async () => new TextEncoder().encode("pdf").buffer });
  Object.defineProperty(input, "files", { value: [pdf] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await vi.waitFor(() => expect(readReport).toHaveBeenCalledTimes(1));
  expect(signals[0].aborted).toBe(false);
  await unmount();
  expect(signals[0].aborted).toBe(true);
});

it("shows a refresh message, not a retry, when the saved mortgage changed elsewhere", async () => {
  save.mockResolvedValue({ ok: false, error: "changed" });
  Element.prototype.scrollIntoView = vi.fn();
  await mount(<MyMortgage {...props} initialSaved={{ loans: fixture().loans, updatedAt: "2026-11-26T11:23:34Z" }} readingAvailable />);
  await click(button(labels.editSaved));
  await click(button(labels.confirmButton));
  await click(button(labels.saveReplaceButton));
  expect(save).toHaveBeenCalledWith(expect.any(Array), "2026-11-26T11:23:34Z");
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(labels.repairDateChanged);
});

it("recovers from a delete that never reached the server", async () => {
  remove.mockRejectedValue(new TypeError("Failed to fetch"));
  await mount(<MyMortgage {...props} initialSaved={{ loans: fixture().loans, updatedAt: "2026-11-26T11:23:34Z" }} readingAvailable />);
  await click(button(labels.deleteSaved));
  await click(button(labels.deleteConfirm));
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(labels.saveError);
  expect(button(labels.deleteSaved).disabled).toBe(false);
});

it("accepts a file again after confirming dropped its failed read", async () => {
  vi.stubGlobal("crypto", webcrypto);
  readReport.mockResolvedValueOnce({ ok: true, file: fixture(), issues: [] }).mockResolvedValue({ ok: false, error: "unreadable" });
  await mount(<MyMortgage {...props} initialSaved={null} readingAvailable />);
  const pdf = (contents: string) => {
    const file = new File([contents], `${contents}.pdf`, { type: "application/pdf" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode(contents).buffer });
    return file;
  };
  const add = async (files: File[], calls: number) => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: files, configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(readReport).toHaveBeenCalledTimes(calls));
    });
  };
  await add([pdf("good"), pdf("bad")], 2);
  await click(button(labels.confirmButton));
  await click(button(labels.editAgain));
  await add([pdf("bad")], 3);
});

it("replaces a stored mortgage that can't be shown using its version", async () => {
  readReport.mockResolvedValue({ ok: true, file: fixture(), issues: [] });
  save.mockResolvedValue({ ok: true, updatedAt: "2026-12-22T10:00:00Z" });
  await mount(<MyMortgage {...props} initialSaved={null} replacesUpdatedAt="2026-11-26T11:23:34Z" readingAvailable />);
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["1"], "r.pdf", { type: "application/pdf" })] });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(readReport).toHaveBeenCalledOnce());
  });
  await click(button(labels.confirmButton));
  await click(button(labels.saveButton));
  expect(save).toHaveBeenCalledWith(expect.any(Array), "2026-11-26T11:23:34Z");
});
