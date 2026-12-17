import { remainingPaymentCounts } from "./checks";
import { isPayoffDate } from "./parse";
import type {
  PayoffAnchorSeries,
  PayoffLoan,
  PayoffReportFile,
  PayoffTrack,
} from "./types";

/**
 * What the user must still settle on the confirm screen before the figures
 * can drive a simulation. Only active tracks count: a closed track is shown
 * for context and owes nothing.
 */

export type PayoffConfirmField =
  | "linkage"
  | "rateType"
  | "repaymentMethod"
  | "annualRatePercent"
  | "monthlyPayment"
  | "endDate"
  | "principal"
  | "marginPercent"
  | "nextResetDate"
  | "anchorSeries"
  | "resetFrequencyMonths";

export interface PayoffMissingField {
  trackIndex: number;
  field: PayoffConfirmField;
}

export function needsReportDate(loan: PayoffLoan): boolean {
  return !isPayoffDate(loan.asOfDate) && loan.tracks.some((track) => track.status === "active");
}

/** A usable reset period: whole months, from one month to 30 years. */
export function isResetPeriod(months: number): boolean {
  return Number.isInteger(months) && months >= 1 && months <= 360;
}

export function missingTrackFields(track: PayoffTrack): PayoffConfirmField[] {
  if (track.status !== "active") return [];
  const missing: PayoffConfirmField[] = [];
  if (track.linkage === "unknown") missing.push("linkage");
  if (track.rateType === "unknown") missing.push("rateType");
  if (track.repaymentMethod === "unknown") missing.push("repaymentMethod");
  if (track.annualRatePercent === null || !(track.annualRatePercent >= 0 && track.annualRatePercent <= 100)) missing.push("annualRatePercent");
  if (track.monthlyPayment === null || track.monthlyPayment < 0 || !Number.isFinite(track.monthlyPayment)) missing.push("monthlyPayment");
  if (!isPayoffDate(track.endDate)) missing.push("endDate");
  if (track.balance.principal === null || !(track.balance.principal > 0) ||
      (track.linkage === "cpi" && track.balance.principal + (track.balance.indexation ?? 0) <= 0)) missing.push("principal");
  if (track.rateType === "variable") {
    if (track.variable?.marginPercent == null || Math.abs(track.variable.marginPercent) > 100) missing.push("marginPercent");
    if (!isPayoffDate(track.variable?.nextResetDate ?? null)) missing.push("nextResetDate");
    if (track.variable?.anchorSeries == null) missing.push("anchorSeries");
    // Optional (60 months when not printed), but a value that is printed
    // must be a whole number of months between resets.
    const reset = track.variable?.resetFrequencyMonths ?? null;
    if (reset !== null && !isResetPeriod(reset)) missing.push("resetFrequencyMonths");
  }
  return missing;
}

export function remainingMonths(loan: PayoffLoan, track: PayoffTrack): number | null {
  if (!loan.asOfDate || !track.endDate) return null;
  // Without the original payment date, use the maturity day as in simulateTrack.
  return remainingPaymentCounts(loan.asOfDate, track.firstPaymentDate, track.endDate)[0] ?? 0;
}

export function missingLoanFields(loan: PayoffLoan): PayoffMissingField[] {
  return loan.tracks.flatMap((track, trackIndex) => {
    const fields = missingTrackFields(track);
    const months = remainingMonths(loan, track);
    if (track.status === "active" && months !== null && (months < 1 || months > 600) &&
        !fields.includes("endDate")) fields.push("endDate");
    return fields.map(field => ({ trackIndex, field }));
  });
}

/**
 * A starting suggestion for the anchor, from how Israeli variable tracks are
 * built: resets of two years or more follow the government bond yield of the
 * same linkage for that period, one-year unlinked resets follow the Makam. Shown as
 * a suggestion; the user can change it.
 */
export function suggestAnchorSeries(track: PayoffTrack): PayoffAnchorSeries | null {
  if (track.rateType !== "variable") return null;
  const months = track.variable?.resetFrequencyMonths ?? null;
  if (months === 12 && track.linkage === "unlinked") return "makam";
  if (months !== null && months >= 24) {
    if (track.linkage === "unlinked") return "governmentBondUnlinked";
    if (track.linkage === "cpi") return "governmentBondLinked";
  }
  return null;
}

/** Fill each variable track's anchor with the suggestion where none was chosen. */
export function withSuggestedAnchors(file: PayoffReportFile): PayoffReportFile {
  return {
    ...file,
    loans: file.loans.map((loan) => ({
      ...loan,
      tracks: loan.tracks.map((track) => {
        if (track.variable === null || track.variable.anchorSeries != null) return track;
        const suggestion = suggestAnchorSeries(track);
        return suggestion === null
          ? track
          : { ...track, variable: { ...track.variable, anchorSeries: suggestion } };
      }),
    })),
  };
}

/**
 * A track whose linkage was not read is treated as unlinked when the report
 * shows no sign of linkage on it: no CPI base index and no linkage amount.
 * Reports leave the linkage cell blank for unlinked tracks; a CPI-linked
 * track always carries a base index or accrued linkage. The user can change it.
 */
export function inferLinkage(track: PayoffTrack): PayoffTrack {
  if (track.linkage !== "unknown") return track;
  const linkageSeen =
    track.cpiBaseIndex !== null || (track.balance.indexation !== null && track.balance.indexation !== 0);
  return linkageSeen ? track : { ...track, linkage: "unlinked" };
}

/** What the confirm screen starts from: inferred linkage, then anchor suggestions. */
export function prepareForConfirm(file: PayoffReportFile): PayoffReportFile {
  return withSuggestedAnchors({
    ...file,
    loans: file.loans.map((loan) => ({ ...loan, tracks: loan.tracks.map(inferLinkage) })),
  });
}
