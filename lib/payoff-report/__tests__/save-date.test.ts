import { beforeEach, expect, it, vi } from "vitest";
import { saveMyMortgage } from "../actions";
import { needsReportDate, prepareForConfirm } from "../confirm";
import { parsePayoffReportFile } from "../parse";
import { readSavedLoans } from "../saved";
import { fictionalTwoLoanFile } from "./fixtures";

const db = vi.hoisted(() => ({
  from: vi.fn(), insert: vi.fn(), update: vi.fn(), eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock("../../supabase/server", () => ({
  createClient: async () => ({ from: db.from, auth: { getUser: async () => ({ data: { user: { id: "test-user" } } }) } }),
}));
const ORIGINAL_VERSION = "2026-11-26T11:23:34.982193+00:00";

beforeEach(() => {
  vi.resetAllMocks();
  for (const method of [db.from, db.insert, db.update, db.eq, db.select]) method.mockReturnValue(db);
  db.maybeSingle.mockResolvedValue({ data: { updated_at: "new-version" }, error: null });
});

it.each([null, "2026-02-30"])("rejects an active loan with report date %s before writing", async (asOfDate) => {
  const loans = fictionalTwoLoanFile().loans.map((loan, i) => i === 1 ? { ...loan, asOfDate } : loan);
  expect(await saveMyMortgage(loans)).toEqual({ ok: false, error: "invalid" });
  expect(db.from).not.toHaveBeenCalled();
});

it("allows an undated loan containing only closed tracks", async () => {
  const loan = fictionalTwoLoanFile().loans[0];
  const loans = [{ ...loan, asOfDate: null, tracks: loan.tracks.filter((track) => track.status === "closed") }];
  expect(await saveMyMortgage(loans)).toEqual({ ok: true, updatedAt: "new-version" });
  expect(db.insert).toHaveBeenCalledOnce();
});

it("repairs the existing version and preserves the user's selected anchor on subsequent reads", async () => {
  const parsed = parsePayoffReportFile(fictionalTwoLoanFile(), "report.pdf");
  if (!parsed.ok) throw Error("fixture must parse");
  const loans = prepareForConfirm(parsed.file).loans;
  loans[0].tracks[1].variable!.anchorSeries = "other";
  const legacy = readSavedLoans(loans.map((loan) => ({ ...loan, asOfDate: null })))!;
  expect(legacy.every(needsReportDate)).toBe(true);
  expect(await saveMyMortgage(loans, ORIGINAL_VERSION)).toEqual({ ok: true, updatedAt: "new-version" });
  expect(db.eq.mock.calls).toEqual([["user_id", "test-user"], ["updated_at", ORIGINAL_VERSION]]);
  expect(readSavedLoans(db.update.mock.calls[0][0].loans)).toEqual(loans);
  db.maybeSingle.mockResolvedValue({ data: null, error: null });
  expect(await saveMyMortgage(loans, ORIGINAL_VERSION)).toEqual({ ok: false, error: "changed" });
  expect(db.insert).not.toHaveBeenCalled();
});

it.each([{ id: "x" }, "", "not-a-date", "2026-11-26T11:23:34Z,user_id.neq.x", "9".repeat(100)])(
  "rejects a malformed concurrency token %j before writing", async (token) => {
    const loans = fictionalTwoLoanFile().loans;
    expect(await saveMyMortgage(loans, token as string)).toEqual({ ok: false, error: "invalid" });
    expect(db.from).not.toHaveBeenCalled();
  },
);

it.each([{ annualRatePercent: -1 }, { monthlyPayment: -1 }, { endDate: "2200-01-01" },
  { annualRatePercent: "9".repeat(500) }, { balance: { principal: 0 } }, { balance: { principal: -100 } }])(
  "blocks invalid confirmed financial values before any write %o", async patch => {
    const loan = fictionalTwoLoanFile().loans[0];
    const result = await saveMyMortgage([{ ...loan, tracks: [{ ...loan.tracks[0], ...patch }] }]);
    expect(result).toEqual({ ok: false, error: "invalid" });
    expect(db.from).not.toHaveBeenCalled();
  },
);

it("never overwrites a mortgage saved meanwhile when the page believed none existed", async () => {
  db.maybeSingle.mockResolvedValue({ data: null, error: { code: "23505" } });
  expect(await saveMyMortgage(fictionalTwoLoanFile().loans.slice(1))).toEqual({ ok: false, error: "changed" });
  expect(db.insert).toHaveBeenCalledOnce();
  expect(db.update).not.toHaveBeenCalled();
});
