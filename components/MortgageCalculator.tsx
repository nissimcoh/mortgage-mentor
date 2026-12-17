"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { draftSource, draftValues, forgetCalculatorDraft, parseCalculatorDraft, readDraftSnapshot, rememberCalculatorDraft, subscribeDraft } from "@/lib/forms/calculator-draft";
import type { ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Locale } from "@/lib/i18n/config";
import { legalLabels } from "@/lib/legal/labels";
import { formatDateOnly, formatDateTimeIsrael } from "@/lib/forms/dates";
import { freshnessStatusText } from "@/lib/forms/freshness";
import type { CalculatorMarketData } from "@/lib/market-data/build-calculator-market-data";
// Type-only import: erased at compile time, so the server-only dictionary
// module is never bundled into this Client Component.
import type { Dictionary } from "@/app/[locale]/dictionaries";
import {
  calculateScenarioSummary,
  calculateTrackSummary,
  currentTrackPayment,
  classifyPaymentPath,
  combinedStabilityScore,
  getForecastFinancingCost,
  nominalAnnualPercentToEffectiveAnnualPercent,
  paymentMonthParts,
  stabilityColorState,
  stabilityKeyForTrackType,
  stabilityLevel,
  trackStabilityScore,
  type MortgageTrackInput,
  type ScenarioSummary,
  type StabilityColorState,
  type StabilityLevel,
} from "@/lib/mortgage";
import {
  isGovernmentBondResetMonths,
  isGovernmentBondTermValid,
} from "@/lib/mortgage/product-catalog";
import {
  applyTracksToQuery,
  classifyCurveFreshnessRole,
  createTrackDraft,
  duplicateTrackDraft,
  formatAmountForDisplay,
  isPinnedCurveMissing,
  isPinnedMakamSnapshotMissing,
  MAX_TRACKS,
  MIN_TRACKS,
  parseAllTrackDrafts,
  parseTrackDraft,
  pinCalculatedDrafts,
  parseTracksFromQuery,
  resolveForecastCurve,
  resolveMakamSnapshot,
  sumEnteredTrackAmounts,
  validateTrackDraft,
  type MarketContextForParsing,
  type TrackDraft,
} from "@/lib/mortgage/scenario-form";
import type { MakamAnchorSnapshot } from "@/lib/market-data/mortgage-forecast-types";
import type { MortgageForecastCurveSnapshot } from "@/lib/market-data/mortgage-forecast-types";
import type { TrustedEditContext } from "@/lib/scenarios/edit-context";
import AmortizationSchedule from "./AmortizationSchedule";
import CopyLinkButton from "./CopyLinkButton";
import SaveScenarioButton from "./SaveScenarioButton";
import EditScenarioSaveButton from "./EditScenarioSaveButton";
import StabilityMeter from "./StabilityMeter";
import MortgageTrackCard, {
  type TrackCardMarketInfo,
} from "./MortgageTrackCard";
import dynamic from "next/dynamic";
import AnimatedNumber from "./AnimatedNumber";
import MixCompositionBar from "./MixCompositionBar";
import { TRACK_COLORS } from "@/lib/ui/track-colors";
import { summarizeMix } from "@/lib/mortgage/mix-overview";
import { buildExampleMix, type ExampleMixKind } from "@/lib/mortgage/example-mixes";
import { roundMoney } from "@/lib/mortgage/amortization";
import Icon from "./Icon";
import ScheduleSelector from "./ScheduleSelector";
import ExportMortgagePdfButton from "./ExportMortgagePdfButton";
import { scheduleBasisForMonth } from "@/lib/mortgage/schedule-certainty";
import { israelIsoDate } from "@/lib/market-data/israeli-banking-calendar";

const COMBINED_SCHEDULE_ID = "combined";

type CalculatorLabels = Dictionary["calculator"];

interface MortgageCalculatorProps {
  locale: Locale;
  labels: CalculatorLabels;
  marketData: CalculatorMarketData;
  saveScenarioLabels: Dictionary["saveScenarioDialog"];
  editScenarioLabels: Dictionary["editScenarioDialog"];
  /** Server-resolved (RLS-scoped, auth-checked) edit context, or null.
   * Never derived client-side from URL metadata — savedScenarioName/
   * savedScenarioUpdatedAt in the URL are not authoritative and must
   * never be read directly into the UI. */
  editContext: TrustedEditContext | null;
  /** True when the request asked for edit mode (a savedScenarioId was
   * present) but it couldn't be resolved — signed out, not found,
   * malformed, or owned by someone else all look identical here. */
  editContextUnavailable: boolean;
}

/** A successfully calculated mix: the inputs it was computed from + result. */
interface SubmittedScenario {
  inputs: MortgageTrackInput[];
  summary: ScenarioSummary;
}

function tryCalculateScenario(
  inputs: MortgageTrackInput[],
): ScenarioSummary | null {
  try {
    return calculateScenarioSummary({ tracks: inputs });
  } catch {
    return null;
  }
}

function createPaymentPreview(market: MarketContextForParsing) {
  // Edits replace only the changed draft. Market changes invalidate all previews.
  const cache = new WeakMap<TrackDraft, number | null>();
  return (draft: TrackDraft) => {
    const cached = cache.get(draft);
    if (cached !== undefined) return cached;
    const input = parseTrackDraft(draft, market);
    let payment = null;
    if (input) {
      try {
        payment = currentTrackPayment(calculateTrackSummary(input));
      } catch {
        // A draft may parse before its forecast assumptions are usable.
      }
    }
    cache.set(draft, payment);
    return payment;
  };
}

interface FreshnessRowData {
  label: string;
  value: ReactNode;
}

/** One label/value line inside a freshness mini-card. Values that are
 * dates or IDs stay LTR even inside the Hebrew (RTL) layout so digits and
 * separators never get visually reordered by the bidi algorithm. */
function FreshnessRow({ label, value }: FreshnessRowData) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-slate-400">{label}</dt>
      <dd dir="ltr" className="text-end text-slate-600">
        {value}
      </dd>
    </div>
  );
}

/** A single compact source card: a heading plus a handful of labeled facts
 * (reference period, publication/effective/checked dates, status), kept as
 * separate rows so they are never mashed into one ambiguous sentence. */
function FreshnessCard({
  title,
  rows,
  technical,
  technicalTitle,
}: {
  title: string;
  rows: FreshnessRowData[];
  /** Optional raw/technical facts (e.g. a curve ID) tucked behind their own
   * disclosure instead of sitting in the default view. */
  technical?: FreshnessRowData[];
  technicalTitle?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <p className="text-sm font-medium text-slate-700">{title}</p>
      <dl className="mt-1 space-y-0.5 text-xs leading-5">
        {rows.map((row) => (
          <FreshnessRow key={row.label} label={row.label} value={row.value} />
        ))}
      </dl>
      {technical && technical.length > 0 && (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-xs text-slate-400">
            {technicalTitle}
          </summary>
          <dl className="mt-1 space-y-0.5 text-xs leading-5">
            {technical.map((row) => (
              <FreshnessRow
                key={row.label}
                label={row.label}
                value={row.value}
              />
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

// Accessible, low-saturation tones + a non-color glyph per state, so the
// meaning never relies on color alone. Green ≠ cheaper; red ≠ "never".
const STABILITY_TONE: Record<
  StabilityColorState,
  { badge: string; icon: string }
> = {
  stable: {
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
    icon: "●",
  },
  moderate: {
    badge: "border-amber-200 bg-amber-50 text-amber-800",
    icon: "◐",
  },
  unstable: { badge: "border-red-200 bg-red-50 text-red-800", icon: "○" },
};

function StabilityBadge({ score, text }: { score: number; text: string }) {
  const tone = STABILITY_TONE[stabilityColorState(score)];
  return (
    <span
      className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${tone.badge}`}
    >
      <span aria-hidden>{tone.icon}</span> {text}
    </span>
  );
}

const PaymentTimeline = dynamic(() => import("./PaymentTimeline"));

export default function MortgageCalculator({
  locale,
  labels,
  marketData,
  saveScenarioLabels,
  editScenarioLabels,
  editContext: editContextFromServer,
  editContextUnavailable,
}: MortgageCalculatorProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const marketDay = useRef<string | null>(null);
  const marketRefreshPending = useRef(false);
  useEffect(() => {
    marketDay.current = israelIsoDate(new Date());
    marketRefreshPending.current = false;
  }, [marketData]);

  // Captured ONCE on mount, not re-read from props on every render. The
  // Server Component parent re-resolves editContext on server navigations
  // and refreshes. Local calculations only update browser history. Replacing
  // this captured context from props would silently refresh the concurrency token
  // during a server refresh — defeating the whole point of
  // capturing "the version I started editing" once, up front. This
  // relies on the same component-identity persistence across
  // searchParams-only navigations that the drafts/submitted state below
  // already depends on.
  const [editState, setEditState] = useState(() => ({
    context: editContextFromServer,
    unavailable: editContextUnavailable,
  }));

  function exitEditMode() {
    const query = new URLSearchParams(searchParams.toString());
    query.delete("savedScenarioId");
    query.delete("savedScenarioUpdatedAt");
    query.delete("savedScenarioName");
    router.replace(`${pathname}?${query.toString()}`, { scroll: false });
    setEditState({ context: null, unavailable: false });
  }

  const market: MarketContextForParsing = useMemo(() => ({
    boiRatePercent: marketData.boiRatePercent,
    curves: marketData.curves,
    makamSnapshots: marketData.makamSnapshots,
  }), [marketData]);

  // Initialize once from the URL (indexed multi-track format, or the legacy
  // single-track params from old shared links). A fully valid URL restores
  // the calculated result as well.
  const [initial] = useState(() => {
    const drafts = parseTracksFromQuery(searchParams) ?? [createTrackDraft()];
    const inputs = parseAllTrackDrafts(drafts, market);
    const summary = inputs ? tryCalculateScenario(inputs) : null;
    return {
      drafts: inputs && summary ? pinCalculatedDrafts(drafts, inputs) : drafts,
      submitted: inputs && summary ? { inputs, summary } : null,
    };
  });

  const [drafts, setDrafts] = useState<TrackDraft[]>(initial.drafts);
  const draftScope = editState.context ? `edit:${editState.context.id}` : "normal";
  const storedDraft = useSyncExternalStore(subscribeDraft, readDraftSnapshot, () => null);
  const recovery = useMemo(() => parseCalculatorDraft(storedDraft), [storedDraft]);
  const source = draftSource(searchParams);
  const canRestore = recovery !== null && recovery.scope === draftScope &&
    (recovery.source === source || (source === "" && draftScope === "normal")) &&
    JSON.stringify(draftValues(recovery.tracks)) !== JSON.stringify(draftValues(drafts));
  const [draftStorageFailed, setDraftStorageFailed] = useState(false);

  function rememberDraft(next: TrackDraft[], nextSource = source) {
    setDraftStorageFailed(!rememberCalculatorDraft(draftScope, nextSource, next));
  }
  // True from loading an example until the visitor edits a field.
  const [exampleLoaded, setExampleLoaded] = useState(false);
  function changeDrafts(next: TrackDraft[]) {
    setDrafts(next);
    setExampleLoaded(false);
    rememberDraft(next);
  }
  const [submitted, setSubmitted] = useState<SubmittedScenario | null>(
    initial.submitted,
  );
  // Snapshot of the exact drafts that produced `submitted`, kept separate
  // from the live (possibly since-edited) `drafts` state — Save must
  // store what's on screen, not whatever the user has half-typed since.
  const [submittedDrafts, setSubmittedDrafts] = useState<TrackDraft[] | null>(
    initial.submitted ? initial.drafts : null,
  );
  const [hasError, setHasError] = useState(false);
  const [invalidSubmitCount, setInvalidSubmitCount] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const errorSummaryRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (invalidSubmitCount === 0) return;
    const firstInvalid = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]:not(:disabled)',
    );
    (firstInvalid ?? errorSummaryRef.current)?.focus();
  }, [invalidSubmitCount]);
  // Which schedule the amortization table shows; purely local view state.
  const [selectedScheduleId, setSelectedScheduleId] =
    useState(COMBINED_SCHEDULE_ID);

  // Jump-to-results: scroll only on an explicit user submit, never when a
  // shared link restores an already-submitted scenario on first load.
  const resultsRef = useRef<HTMLElement>(null);
  const justSubmittedRef = useRef(false);

  useEffect(() => {
    if (submitted && justSubmittedRef.current) {
      justSubmittedRef.current = false;
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [submitted]);

  function scrollToResults() {
    resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const intlLocale = locale === "he" ? "he-IL" : "en-US";
  const currencyFormat = useMemo(() => new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "ILS",
    maximumFractionDigits: 2,
  }), [intlLocale]);
  const wholeCurrencyFormat = useMemo(() => new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "ILS",
    maximumFractionDigits: 0,
  }), [intlLocale]);
  const numberFormat = useMemo(() => new Intl.NumberFormat(intlLocale), [intlLocale]);
  const trackTypeLabels: Record<MortgageTrackInput["type"], string> = {
    prime: labels.trackTypePrime,
    variableGovernmentBond: labels.trackTypeGovernmentBond,
    variableMakam: labels.trackTypeMakam,
    fixedLinked: labels.trackTypeFixedLinked,
    variableLinked: labels.trackTypeVariableLinked,
    fixedUnlinked: labels.trackTypeFixedUnlinked,
  };
  const percentFormat = useMemo(() => new Intl.NumberFormat(intlLocale, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }), [intlLocale]);
  // Reference months are built as Date.UTC(year, month, 1); formatting them
  // in UTC keeps the month correct for viewers west of UTC (and identical
  // between the server render and hydration).
  const monthYearFormat = useMemo(() => new Intl.DateTimeFormat(intlLocale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }), [intlLocale]);

  function curveReferenceLabel(curve: MortgageForecastCurveSnapshot): string {
    const month = monthYearFormat.format(
      new Date(Date.UTC(curve.referenceYear, curve.referenceMonth - 1, 1)),
    );
    const average =
      curve.averageType === "calendar"
        ? labels.averageCalendar
        : labels.averageIndex;
    return `${month} · ${average}`;
  }

  /** All current sources are Bank of Israel adapters; falls back to the
   * raw ID for any future source that isn't. */
  function sourceDisplayName(sourceId: string): string {
    return sourceId.startsWith("boi-") ? labels.freshnessSourceBoi : sourceId;
  }

  function marketInfoForDraft(draft: TrackDraft): TrackCardMarketInfo {
    const curve = resolveForecastCurve(draft, market);
    const makamSnapshot =
      draft.trackType === "variableMakam"
        ? (resolveMakamSnapshot(draft, market) as MakamAnchorSnapshot | null)
        : null;
    return {
      boiRatePercent: marketData.boiRatePercent,
      primeRatePercent:
        Math.round((marketData.boiRatePercent + 1.5) * 100) / 100,
      curveReferenceLabel: curve
        ? curveReferenceLabel(curve as MortgageForecastCurveSnapshot)
        : "—",
      curveIsFallback:
        marketData.curveStatus === "fallback" ||
        (curve as MortgageForecastCurveSnapshot | null)?.status === "fallback",
      curveIsMissing: isPinnedCurveMissing(draft, market),
      makamAnchorLabel: makamSnapshot
        ? `${Math.round(makamSnapshot.anchorPercent * 100) / 100}% (${monthYearFormat.format(
            new Date(
              Date.UTC(
                makamSnapshot.referenceYear,
                makamSnapshot.referenceMonth - 1,
                1,
              ),
            ),
          )})`
        : null,
      makamAnchorIsMissing: isPinnedMakamSnapshotMissing(draft, market),
      expectedInflationLabel:
        (draft.trackType === "fixedLinked" || draft.trackType === "variableLinked") &&
        curve !== null &&
        ((curve as MortgageForecastCurveSnapshot).expectedCpiIndex?.length ??
          0) >= 13
          ? percentFormat.format(
              ((curve as MortgageForecastCurveSnapshot).expectedCpiIndex[12] /
                (curve as MortgageForecastCurveSnapshot).expectedCpiIndex[0] -
                1),
            )
          : null,
    };
  }

  /** Fills the localized "Month {m} — year {y}, month {my}" template. */
  function formatMaxMonth(month: number): string {
    const parts = paymentMonthParts(month);
    return labels.maxMonthTemplate
      .replace("{m}", numberFormat.format(parts.month))
      .replace("{y}", numberFormat.format(parts.year))
      .replace("{my}", numberFormat.format(parts.monthOfYear));
  }

  /** Local calculations need no server navigation. Recovery may need to load
   * historical market references, so that path still uses the server router. */
  function syncQuery(nextDrafts: TrackDraft[], { remember = true, loadMarketReferences = false } = {}) {
    const query = new URLSearchParams(searchParams.toString());
    applyTracksToQuery(query, nextDrafts);
    if (remember) rememberDraft(nextDrafts, draftSource(query));
    const url = `${pathname}?${query.toString()}`;
    const today = israelIsoDate(new Date());
    // A long-lived tab must re-evaluate banking-day activation server-side.
    // Keep edits in the router while a refresh is pending, so its older URL
    // cannot overwrite a newer local history update when the response arrives.
    if (loadMarketReferences || marketRefreshPending.current || today !== marketDay.current) {
      marketRefreshPending.current = true;
      router.replace(url, { scroll: false });
    }
    else window.history.replaceState(null, "", url);
  }

  function updateTrack(
    id: string,
    field: keyof Omit<TrackDraft, "id">,
    value: string,
  ) {
    changeDrafts(
      drafts.map((draft) => {
        if (draft.id !== id) return draft;
        const next = { ...draft, [field]: value };
        // A term stays selected only if it is an exact option of the new
        // product/frequency; otherwise it clears and the user must make an
        // explicit valid choice — never a silent substitution.
        if (field === "resetPeriodMonths") {
          const reset = Number(value);
          if (
            !isGovernmentBondResetMonths(reset) ||
            !isGovernmentBondTermValid(reset, Number(next.years))
          ) {
            next.years = "";
          }
        }
        if (field === "trackType") {
          if (value === "variableLinked") {
            next.resetPeriodMonths = "60";
            if (!isGovernmentBondTermValid(60, Number(next.years))) next.years = "";
          } else if (value === "variableGovernmentBond") {
            next.resetPeriodMonths = "";
            next.years = "";
          } else if (value === "variableMakam" || value === "fixedLinked") {
            next.resetPeriodMonths = "";
            if (!Number.isInteger(Number(next.years)) || next.years === "") {
              next.years = "";
            }
          }
          if (
            value === "variableGovernmentBond" ||
            value === "variableMakam" ||
            value === "fixedLinked" || value === "variableLinked"
          ) {
            next.repaymentMethod = "spitzer";
          }
        }
        return next;
      }),
    );
  }

  function handleAmountBlur(id: string) {
    changeDrafts(
      drafts.map((draft) =>
        draft.id === id
          ? { ...draft, amount: formatAmountForDisplay(draft.amount) }
          : draft,
      ),
    );
  }

  function addTrack() {
    if (drafts.length >= MAX_TRACKS) return;
    const next = [...drafts, createTrackDraft()];
    setDrafts(next);
    syncQuery(next);
  }

  function removeTrack(id: string) {
    if (drafts.length <= MIN_TRACKS) return;
    const next = drafts.filter((draft) => draft.id !== id);
    setDrafts(next);
    syncQuery(next);
  }

  function duplicateTrack(id: string) {
    if (drafts.length >= MAX_TRACKS) return;
    const index = drafts.findIndex((draft) => draft.id === id);
    if (index === -1) return;
    const next = [
      ...drafts.slice(0, index + 1),
      duplicateTrackDraft(drafts[index]),
      ...drafts.slice(index + 1),
    ];
    setDrafts(next);
    syncQuery(next);
  }

  /** Calculates `source` and shows the result; false when it does not parse. */
  function calculate(source: TrackDraft[]): boolean {
    const inputs = parseAllTrackDrafts(source, market);
    const summary = inputs ? tryCalculateScenario(inputs) : null;
    if (!inputs || !summary) return false;

    // Stamp the curve/anchor each variable-style track actually used, so
    // the URL pins them and a shared link reproduces this calculation.
    const stamped = pinCalculatedDrafts(source, inputs);

    justSubmittedRef.current = true;
    setDrafts(stamped);
    setSubmitted({ inputs, summary });
    setSubmittedDrafts(stamped);
    setHasError(false);
    setSelectedScheduleId(COMBINED_SCHEDULE_ID);
    syncQuery(stamped);
    return true;
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (calculate(drafts)) return;
    setSubmitted(null);
    setHasError(true);
    setInvalidSubmitCount(count => count + 1);
  }

  /** One tap to a full worked example for a visitor with no offer yet. */
  function loadExample(kind: ExampleMixKind) {
    const example = buildExampleMix(kind, Math.round((marketData.boiRatePercent + 1.5) * 100) / 100);
    // Without a usable forecast curve a linked track cannot be calculated:
    // still fill the form so the visitor can see and adjust it.
    if (!calculate(example)) {
      setDrafts(example);
      setSubmitted(null);
      setSubmittedDrafts(null);
      syncQuery(example);
    }
    setExampleLoaded(true);
  }

  const enteredTotal = sumEnteredTrackAmounts(drafts);
  const mix = summarizeMix(drafts);
  const shareFormat = useMemo(() => new Intl.NumberFormat(intlLocale, { style: "percent", maximumFractionDigits: 0 }), [intlLocale]);
  // Live feedback while typing: each complete track's first payment at
  // today's rate, and their sum once every track is complete. Deferred so a
  // slow device keeps typing smooth; Calculate still produces the full result.
  const deferredDrafts = useDeferredValue(drafts);
  const previewPayment = useMemo(() => createPaymentPreview(market), [market]);
  const live = useMemo(() => {
    const perTrack = deferredDrafts.map(previewPayment);
    const complete = perTrack.every((payment): payment is number => payment !== null);
    return {
      perTrack: Object.fromEntries(deferredDrafts.map((draft, index) => [draft.id, perTrack[index]])) as Record<string, number | null>,
      total: complete ? roundMoney(perTrack.reduce<number>((sum, payment) => sum + (payment ?? 0), 0)) : null,
    };
  }, [deferredDrafts, previewPayment]);
  const formIsBlank = drafts.length === 1 && drafts[0].amount === "" && drafts[0].ratePercent === "" &&
    drafts[0].currentRatePercent === "" && drafts[0].years === "";
  const showExamples = formIsBlank && submitted === null && !editState.context;
  const resultsAreStale = submittedDrafts !== null &&
    JSON.stringify(drafts) !== JSON.stringify(submittedDrafts);

  function restoreDraft() {
    if (!canRestore || !recovery) return;
    setDrafts(recovery.tracks);
    setSubmitted(null);
    setSubmittedDrafts(null);
    setHasError(false);
    setSelectedScheduleId(COMBINED_SCHEDULE_ID);
    syncQuery(recovery.tracks, { loadMarketReferences: true });
  }

  function clearDraft() {
    const blank = [createTrackDraft()];
    setExampleLoaded(false);
    setDrafts(blank);
    setSubmitted(null);
    setSubmittedDrafts(null);
    setHasError(false);
    setSelectedScheduleId(COMBINED_SCHEDULE_ID);
    syncQuery(blank, { remember: false });
    forgetCalculatorDraft();
    setDraftStorageFailed(false);
  }

  function submittedUrl() {
    const url = new URL(window.location.href);
    // A shared calculation carries only its computed inputs, never edit metadata.
    const query = new URLSearchParams();
    applyTracksToQuery(query, submittedDrafts ?? []);
    url.search = query.toString();
    return url.toString();
  }


  const stabilityLevelLabels: Record<StabilityLevel, string> = {
    veryHigh: labels.stabilityVeryHigh,
    high: labels.stabilityHigh,
    medium: labels.stabilityMedium,
    low: labels.stabilityLow,
    veryLow: labels.stabilityVeryLow,
  };
  const formatStability = (score: number) =>
    `${numberFormat.format(Math.round(score))}/100 · ${stabilityLevelLabels[stabilityLevel(score)]}`;

  const scenarioStability = submitted
    ? combinedStabilityScore(
        submitted.inputs.map((input) => ({
          trackType: stabilityKeyForTrackType(input.type),
          loanAmount: input.loanAmount,
        })),
      )
    : 0;

  const totalPrincipal = submitted
    ? submitted.inputs.reduce((sum, input) => sum + input.loanAmount, 0)
    : 0;
  const stabilityLevelLabel = stabilityLevelLabels[stabilityLevel(scenarioStability)];
  const stabilityAccessibleLabel =
    submitted && submitted.inputs.length > 1
      ? labels.stabilityCombinedLabel
      : labels.stabilityTrackLabel;

  /** One plain-language sentence, derived only from values the engine has
   * already computed — never a recommendation, never an invented figure.
   * classifyPaymentPath reads the combined schedule directly so declining
   * paths (equal-principal, a shorter track ending) are told apart from a
   * genuinely rising forecast rather than lumped in with "stable". */
  function buildInsightSentence(): string {
    if (!submitted) return "";
    const { summary } = submitted;
    const first = numberFormat.format(
      Math.round(summary.currentCombinedFirstPayment),
    );
    const total = numberFormat.format(Math.round(summary.totalPayment));
    const classification = classifyPaymentPath(summary.combinedSchedule);

    if (classification === "flat") {
      return labels.insightFlatTemplate
        .replace("{first}", first)
        .replace("{total}", total);
    }
    if (classification === "rising") {
      const highest = numberFormat.format(Math.round(summary.maximumPayment));
      const month = numberFormat.format(summary.monthOfMaximumPayment);
      return labels.insightRisingTemplate
        .replace("{first}", first)
        .replace("{highest}", highest)
        .replace("{month}", month)
        .replace("{total}", total);
    }
    return labels.insightNonRisingTemplate
      .replace("{first}", first)
      .replace("{total}", total);
  }

  const fieldExplanations = [
    { term: labels.trackAmountLabel, explanation: labels.trackAmountHelp },
    { term: labels.trackTypeLabel, explanation: labels.trackTypeHelp },
    {
      term: labels.repaymentMethodLabel,
      explanation: labels.repaymentMethodHelp,
    },
    { term: labels.yearsLabel, explanation: labels.yearsHelp },
    { term: labels.interestRateLabel, explanation: labels.interestRateHelp },
  ];

  const hasVariableStyleTrack =
    submitted?.inputs.some((input) => input.type !== "fixedUnlinked") ?? false;
  const hasScenarioOverride =
    submitted?.inputs.some(
      (input) =>
        input.type !== "fixedUnlinked" && input.forecastMode !== "official",
    ) ?? false;

  // Which schedule is on display. Falls back to combined if the selection
  // no longer exists (e.g. fewer tracks after a recalculation).
  const selectedTrackIndex =
    submitted && selectedScheduleId !== COMBINED_SCHEDULE_ID
      ? Number(selectedScheduleId)
      : null;
  const selectedTrackSummary =
    submitted &&
    selectedTrackIndex !== null &&
    submitted.summary.trackSummaries[selectedTrackIndex] !== undefined
      ? submitted.summary.trackSummaries[selectedTrackIndex]
      : null;

  const isSingleTrack = submitted !== null && submitted.inputs.length === 1;
  const displayedSchedule = useMemo(() => submitted
    ? isSingleTrack
      ? submitted.summary.trackSummaries[0].schedule
      : (selectedTrackSummary?.schedule ?? submitted.summary.combinedSchedule)
    : [], [submitted, isSingleTrack, selectedTrackSummary]);

  // A prime/variable track in official/stress mode: its schedule is a
  // forecast and gets the BOI-curve title; constant mode stays ordinary.
  const isForecastSensitive = (input: MortgageTrackInput) =>
    input.type !== "fixedUnlinked" && input.forecastMode !== "constant";
  const displayedTrackInput = submitted
    ? isSingleTrack
      ? submitted.inputs[0]
      : selectedTrackSummary !== null && selectedTrackIndex !== null
        ? submitted.inputs[selectedTrackIndex]
        : null
    : null;
  const displayedIsForecast =
    displayedTrackInput !== null && isForecastSensitive(displayedTrackInput);
  const displayedIsCombined =
    submitted !== null && !isSingleTrack && selectedTrackSummary === null;
  const scenarioHasForecastTrack =
    submitted?.inputs.some(isForecastSensitive) ?? false;

  const trackScheduleBaseTitle = displayedIsForecast
    ? labels.forecastScheduleTitle
    : labels.scheduleTitle;
  const scheduleTitle = submitted
    ? isSingleTrack
      ? trackScheduleBaseTitle
      : selectedTrackSummary !== null && selectedTrackIndex !== null
        ? `${trackScheduleBaseTitle} — ${labels.trackLabel} ${selectedTrackIndex + 1}`
        : labels.scheduleTitleCombined
    : labels.scheduleTitle;

  // The forecast note appears only when the displayed schedule's month 1
  // actually differs from the visible first payment (≥ 1 agora), and never
  // repeats the forecast month-1 amount.
  const displayedFirstDiffers =
    submitted !== null &&
    displayedSchedule.length > 0 &&
    Math.abs(
      displayedSchedule[0].payment -
        (displayedIsCombined
          ? submitted.summary.currentCombinedFirstPayment
          : (submitted.summary.trackSummaries[
              isSingleTrack ? 0 : (selectedTrackIndex ?? 0)
            ]?.forecast?.currentFirstPayment ??
            submitted.summary.trackSummaries[
              isSingleTrack ? 0 : (selectedTrackIndex ?? 0)
            ]?.variableForecast?.currentFirstPayment ??
            submitted.summary.trackSummaries[
              isSingleTrack ? 0 : (selectedTrackIndex ?? 0)
            ]?.cpiForecast?.currentFirstPayment ??
            displayedSchedule[0].payment)),
    ) >= 0.01;
  const scheduleNotes = useMemo(() => displayedIsCombined
    ? [
        labels.weightedRateNote,
        ...(scenarioHasForecastTrack && displayedFirstDiffers
          ? [labels.forecastScheduleNote]
          : []),
      ]
    : displayedIsForecast && displayedFirstDiffers
      ? [labels.forecastScheduleNote]
      : [], [displayedIsCombined, scenarioHasForecastTrack, displayedFirstDiffers, displayedIsForecast, labels]);

  const scheduleOptions = useMemo(() => submitted
    ? [
        { id: COMBINED_SCHEDULE_ID, label: labels.combinedLabel },
        ...submitted.inputs.map((_, index) => ({
          id: String(index),
          label: `${labels.trackLabel} ${index + 1}`,
        })),
      ]
    : [], [submitted, labels]);

  const rowBases = useMemo(() => {
    if (!submitted) return [];
    const inputs = displayedTrackInput ? [displayedTrackInput] : submitted.inputs;
    return displayedSchedule.map((entry) => scheduleBasisForMonth(inputs, entry.month));
  }, [submitted, displayedTrackInput, displayedSchedule]);
  const scheduleSelector = useMemo(() => isSingleTrack ? undefined : (
    <ScheduleSelector
      options={scheduleOptions}
      selectedId={selectedTrackSummary !== null && selectedTrackIndex !== null
        ? String(selectedTrackIndex) : COMBINED_SCHEDULE_ID}
      onSelect={setSelectedScheduleId}
    />
  ), [isSingleTrack, scheduleOptions, selectedTrackSummary, selectedTrackIndex]);
  // Curve arrays can contain thousands of values: serialize only on a new calculation.
  const timelineKey = useMemo(() => JSON.stringify(submitted?.inputs), [submitted]);

  const showPerTrackSection =
    submitted !== null && (!isSingleTrack || hasVariableStyleTrack);

  return (
    <div className="w-full">
      {canRestore && <div role="status" className="mb-4 rounded-xl border border-accent/30 bg-accent-soft p-4 text-sm">
        <p>{labels.draftFound}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={restoreDraft} className="min-h-11 rounded-full bg-accent px-4 py-2 font-medium text-white transition-colors hover:bg-accent-strong">{labels.draftRestore}</button>
          <button type="button" onClick={forgetCalculatorDraft} className="min-h-11 rounded-full bg-black/[.055] px-4 py-2 transition-colors hover:bg-black/[.09]">{labels.draftDiscard}</button>
        </div>
      </div>}
      {(marketData.boiRateStatus === "fallback" || marketData.boiRateIsStale) && (
        <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">{labels.rateDataWarning}</p>
      )}
      {editState.context ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft px-4 py-2.5 text-sm text-slate-700">
          <span>
            {labels.editModeBannerTemplate.replace(
              "{name}",
              editState.context.name,
            )}
          </span>
          <button
            type="button"
            onClick={exitEditMode}
            className="text-sm font-medium text-accent underline underline-offset-2"
          >
            {labels.editModeExitLabel}
          </button>
        </div>
      ) : (
        editState.unavailable && (
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
            {labels.editContextUnavailableNotice}
          </div>
        )
      )}

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="glass-form glass-panel p-4 sm:p-7"
      >
        {/* Live overview of the mix as it is typed: total, split by track,
            and the fixed-rate share against the one-third rule. */}
        <div className="mb-5 border-b border-slate-100 pb-5">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <p className="text-[13px] text-slate-500">{labels.mixTotalShort}</p>
              <p className="text-3xl font-semibold leading-tight tracking-tight tabular-nums text-slate-900 sm:text-4xl">
                <span className="sr-only">{labels.totalAmountLabel}: </span>
                <strong className="font-semibold"><bdi>{wholeCurrencyFormat.format(enteredTotal)}</bdi></strong>
              </p>
            </div>
            <p className="text-[13px] text-slate-500">
              {labels.tracksCountLabel}:{" "}
              <strong className="font-semibold text-slate-900">{numberFormat.format(drafts.length)}</strong>
            </p>
          </div>
          {mix.total > 0 && (
            <>
              <div role="img" aria-label={labels.mixBarLabel} className="mt-4 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-slate-100">
                {drafts.map((draft, index) => mix.shares[index] > 0 && (
                  <span key={draft.id} className="h-full transition-[width] duration-300 ease-out"
                    style={{ width: `${mix.shares[index] * 100}%`, backgroundColor: TRACK_COLORS[index] }} />
                ))}
              </div>
              <Link href={`/${locale}/learn#term-reg-fixed-share`} prefetch={false} title={labels.fixedShareLinkLabel}
                className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${mix.meetsFixedThird ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
                <span aria-hidden="true">{mix.meetsFixedThird ? "●" : "◐"}</span>
                {(mix.meetsFixedThird ? labels.fixedShareOk : labels.fixedShareLow).replace("{share}", shareFormat.format(mix.fixedShare))}
                <Icon name="chevron" size={11} strokeWidth={2.4} className="rtl:-scale-x-100" />
              </Link>
            </>
          )}
        </div>

        {showExamples && (
          <div className="mb-5 rounded-2xl bg-accent-soft/60 p-4">
            <p className="text-sm font-medium text-slate-900">{labels.examplesTitle}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => loadExample("threeTracks")} className="min-h-10 rounded-full bg-white px-4 text-sm font-medium text-accent shadow-sm transition-colors hover:bg-slate-50">{labels.exampleMix}</button>
              <button type="button" onClick={() => loadExample("singleFixed")} className="min-h-10 rounded-full bg-white px-4 text-sm font-medium text-accent shadow-sm transition-colors hover:bg-slate-50">{labels.exampleSingle}</button>
            </div>
          </div>
        )}
        {exampleLoaded && (
          <p role="status" className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">{labels.exampleNote}</p>
        )}

        <div className="flex flex-col gap-3">
          {drafts.map((draft, index) => {
            const livePayment = live.perTrack[draft.id] ?? null;
            return (
              <MortgageTrackCard
                key={draft.id}
                index={index}
                draft={draft}
                labels={labels}
                market={marketInfoForDraft(draft)}
                fieldErrors={hasError ? validateTrackDraft(draft) : {}}
                color={TRACK_COLORS[index]}
                shareLabel={mix.shares[index] > 0 && drafts.length > 1 ? labels.trackShareOfMix.replace("{share}", shareFormat.format(mix.shares[index])) : null}
                livePaymentLabel={livePayment === null ? null : wholeCurrencyFormat.format(Math.round(livePayment))}
                canRemove={drafts.length > MIN_TRACKS}
                canDuplicate={drafts.length < MAX_TRACKS}
                onChange={(field, value) => updateTrack(draft.id, field, value)}
                onAmountBlur={() => handleAmountBlur(draft.id)}
                onRemove={() => removeTrack(draft.id)}
                onDuplicate={() => duplicateTrack(draft.id)}
              />
            );
          })}
        </div>

        {drafts.length < MAX_TRACKS && (
          <button
            type="button"
            onClick={addTrack}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            {labels.addTrack}
          </button>
        )}

        {/* Stays at the bottom of the screen while the form is in view, so
            the running payment and Calculate are always within reach. */}
        <div className="calc-bar">
          <div className="min-w-0">
            <p className="text-[11px] leading-4 text-slate-500 sm:text-xs">{live.total === null ? labels.liveHint : labels.liveFirstPayment}</p>
            {live.total !== null && (
              <output className="block text-xl font-semibold leading-tight tracking-tight tabular-nums text-slate-900 sm:text-2xl">
                <bdi>{wholeCurrencyFormat.format(Math.round(live.total))}</bdi>
              </output>
            )}
          </div>
          <button
            type="submit"
            className="glass-button min-h-12 shrink-0 px-6 text-base font-medium text-white sm:px-8 sm:text-[17px]"
          >
            {labels.calculateButton}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={clearDraft} className="min-h-11 rounded-full bg-black/[.055] px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-black/[.09]">{labels.draftClear}</button>
          {submitted && (
            <button
              type="button"
              onClick={scrollToResults}
              className="min-h-11 rounded-full bg-black/[.055] px-4 py-2 text-sm text-slate-700 transition hover:bg-black/[.09]"
            >
              {labels.viewResultsButton} <span aria-hidden>↓</span>
            </button>
          )}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">{draftStorageFailed ? labels.draftStorageUnavailable : labels.draftPrivacy}</p>

        <details className="glass-track mt-5 px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">
            {labels.fieldHelpTitle}
          </summary>
          <p className="mt-3 text-sm leading-6 text-slate-600">{labels.repaymentMethodsHelp}</p>
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {fieldExplanations.map((item) => (
              <div key={item.term}>
                <dt className="font-medium text-slate-700">{item.term}</dt>
                <dd className="leading-6 text-slate-600">{item.explanation}</dd>
              </div>
            ))}
          </dl>
        </details>
      </form>

      {hasError && (
        <p
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {labels.invalidInput}
        </p>
      )}

      {submitted && (
        <>
          <section id="results" ref={resultsRef} className="mm-reveal mt-12 scroll-mt-20">
            <h2 className="mb-4 text-2xl font-semibold tracking-tight sm:text-3xl">
              {labels.combinedResultsTitle}
            </h2>
            <nav aria-label={labels.resultsNavLabel} className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              {[
                { id: "results", label: labels.navSummary },
                { id: "results-timeline", label: labels.navTimeline },
                ...(showPerTrackSection ? [{ id: "results-tracks", label: labels.navTracks }] : []),
                { id: "results-schedule", label: labels.navSchedule },
              ].map((item) => (
                <a key={item.id} href={`#${item.id}`} className="glass-secondary shrink-0 px-3.5 py-1.5 text-sm text-slate-700">{item.label}</a>
              ))}
            </nav>

            {resultsAreStale && (
              <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                {labels.resultsStaleNotice}
              </p>
            )}

            {/* Hero: the dominant figure on the whole screen, grouped with
                the stability meter in one panel — not two separate cards. */}
            <div className="glass-hero p-6 sm:p-9">
              <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-medium text-slate-600">
                    {labels.firstMonthlyPaymentLabel}
                  </div>
                  <div className="mt-2 text-5xl font-semibold leading-none tracking-tight tabular-nums text-slate-900 sm:text-7xl">
                    <AnimatedNumber value={submitted.summary.currentCombinedFirstPayment} format={(value) => currencyFormat.format(value)} />
                  </div>
                  <div className="mt-1 text-sm text-slate-600">
                    {labels.heroFirstPaymentContext}
                  </div>
                </div>
                <StabilityMeter
                  score={scenarioStability}
                  levelLabel={stabilityLevelLabel}
                  accessibleLabel={stabilityAccessibleLabel}
                />
              </div>
              {submitted.inputs.length > 1 && totalPrincipal > 0 && (
                <MixCompositionBar
                  title={labels.mixCompositionTitle}
                  items={submitted.inputs.map((input, index) => ({
                    label: `${labels.trackLabel} ${index + 1} · ${trackTypeLabels[input.type]}`,
                    amount: wholeCurrencyFormat.format(input.loanAmount),
                    share: shareFormat.format(input.loanAmount / totalPrincipal),
                    fraction: input.loanAmount / totalPrincipal,
                  }))}
                />
              )}
            </div>

            {/* Actions: Save is primary, Share/Copy is secondary. No
                Compare stub here — it would compete with real actions for
                no reason until saved scenarios exist to compare against. */}
            <div className="mt-5 flex flex-wrap items-start gap-2">
              {submittedDrafts && editState.context && (
                <EditScenarioSaveButton
                  locale={locale}
                  buttonLabel={labels.saveScenarioButton}
                  drafts={submittedDrafts}
                  editContext={{
                    id: editState.context.id,
                    name: editState.context.name,
                    expectedUpdatedAt: editState.context.updatedAt,
                  }}
                  onUpdated={(saved) => {
                    const savedId = editState.context?.id;
                    setEditState(current => current.context?.id === savedId && current.context
                      ? { ...current, context: { ...current.context, ...saved } }
                      : current);
                  }}
                  labels={editScenarioLabels}
                  saveScenarioLabels={saveScenarioLabels}
                />
              )}
              {submittedDrafts && !editState.context && (
                <SaveScenarioButton
                  locale={locale}
                  buttonLabel={labels.saveScenarioButton}
                  drafts={submittedDrafts}
                  labels={saveScenarioLabels}
                />
              )}
              <CopyLinkButton
                buttonLabel={labels.copyScenarioLinkButton}
                successText={labels.copyScenarioLinkSuccess}
                fallbackText={labels.copyScenarioLinkFallback}
                getUrl={submittedUrl}
              />
              <ExportMortgagePdfButton inputs={submitted.inputs} summary={submitted.summary} marketData={marketData} locale={locale} labels={labels} disabled={resultsAreStale} />
            </div>
            <p className="mt-2 max-w-3xl text-xs leading-5 text-slate-500">{legalLabels[locale].share}</p>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">{labels.pdfHelp}</p>

            {/* Secondary metrics: a quiet stat row, not four more cards. */}
            <dl className="glass-panel mt-6 grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4 sm:p-7">
              <div>
                <dt className="text-xs text-slate-500">
                  {labels.forecastMaxPaymentLabel}
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  <AnimatedNumber value={submitted.summary.maximumPayment} format={(value) => currencyFormat.format(value)} />
                </dd>
                <dd className="mt-0.5 text-xs text-slate-500">
                  {formatMaxMonth(submitted.summary.monthOfMaximumPayment)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">
                  {labels.forecastTotalPaymentLabel}
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  <AnimatedNumber value={submitted.summary.totalPayment} format={(value) => currencyFormat.format(value)} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">
                  {labels.financingCostLabel}
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  <AnimatedNumber value={getForecastFinancingCost(submitted.summary)} format={(value) => currencyFormat.format(value)} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">
                  {labels.mortgageAmountLabel}
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  {wholeCurrencyFormat.format(totalPrincipal)}
                </dd>
              </div>
            </dl>

            {/* Tertiary: lower-priority, still available, visibly quieter. */}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
              <span>
                {labels.numberOfPayments}{" "}
                <span className="tabular-nums text-slate-600">
                  {numberFormat.format(submitted.summary.numberOfPayments)}
                </span>
              </span>
              <span>
                {labels.forecastOverallRateLabel}{" "}
                <span className="tabular-nums text-slate-600">
                  {percentFormat.format(
                    submitted.summary.forecastOverallRatePercent / 100,
                  )}
                </span>
              </span>
            </div>

            <p className="mt-4 text-sm leading-6 text-slate-700">
              {buildInsightSentence()}
            </p>

            {hasScenarioOverride && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                {labels.stressScenarioNote}
              </p>
            )}
            <p className="mt-3 text-sm leading-6 text-slate-500">
              {labels.mixHelp}
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              {labels.stabilityDisclaimer}
            </p>
          </section>

          <div id="results-timeline" className="scroll-mt-20">
            <PaymentTimeline
              key={timelineKey}
              schedule={submitted.summary.combinedSchedule}
              tracks={submitted.inputs}
              locale={locale}
              labels={labels}
            />
          </div>

          {showPerTrackSection && (
            <section id="results-tracks" className="mt-10 scroll-mt-20">
              <h2 className="mb-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                {labels.perTrackResultsTitle}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {submitted.inputs.map((input, index) => {
                  const trackSummary = submitted.summary.trackSummaries[index];
                  const isEqualPrincipal =
                    input.repaymentMethod === "equalPrincipal";
                  const methodLabel = isEqualPrincipal
                    ? labels.repaymentMethodEqualPrincipal
                    : labels.repaymentMethodSpitzer;

                  const commonRows = [
                    {
                      label: labels.trackAmountLabel,
                      value: wholeCurrencyFormat.format(input.loanAmount),
                    },
                    {
                      label: labels.yearsLabel,
                      value:
                        input.years === 1
                          ? labels.yearSingular
                          : `${numberFormat.format(input.years)} ${labels.yearsPlural}`,
                    },
                  ];

                  // Prime and variable-unlinked share the forecast row
                  // layout; the visible first payment is ALWAYS the
                  // today's-rate payment (forecast month 1 stays internal).
                  const forecastResults =
                    trackSummary.forecast ??
                    trackSummary.variableForecast ??
                    trackSummary.cpiForecast;
                  const rows =
                    input.type !== "fixedUnlinked" && forecastResults
                      ? [
                          ...commonRows,
                          {
                            label: labels.primeOfferedRateLabel,
                            value: percentFormat.format(
                              input.currentCustomerRatePercent / 100,
                            ),
                          },
                          ...((input.type === "variableGovernmentBond" || input.type === "variableLinked")
                            ? [
                                {
                                  label: labels.resetPeriodLabel,
                                  value:
                                    {
                                      24: labels.resetEvery2Years,
                                      30: labels.resetEvery2HalfYears,
                                      36: labels.resetEvery3Years,
                                      60: labels.resetEvery5Years,
                                      84: labels.resetEvery7Years,
                                      120: labels.resetEvery10Years,
                                    }[input.resetPeriodMonths] ??
                                    String(input.resetPeriodMonths),
                                },
                              ]
                            : []),
                          ...(input.type === "variableMakam" &&
                          trackSummary.variableForecast?.makamAnchorPercent !==
                            undefined
                            ? [
                                {
                                  label: labels.makamAnchorLabel,
                                  value: percentFormat.format(
                                    trackSummary.variableForecast
                                      .makamAnchorPercent / 100,
                                  ),
                                },
                              ]
                            : []),
                          ...((input.type === "fixedLinked" || input.type === "variableLinked") &&
                          trackSummary.cpiForecast
                            ? [
                                {
                                  label: labels.expectedInflationLabel,
                                  value: percentFormat.format(
                                    trackSummary.cpiForecast
                                      .firstYearExpectedInflationPercent / 100,
                                  ),
                                },
                              ]
                            : []),
                          {
                            label: labels.firstMonthlyPaymentLabel,
                            value: currencyFormat.format(
                              forecastResults.currentFirstPayment,
                            ),
                          },
                          {
                            label: labels.forecastMaxPaymentLabel,
                            value: `${currencyFormat.format(
                              forecastResults.forecastMaximumPayment,
                            )} (${formatMaxMonth(
                              forecastResults.monthOfForecastMaximumPayment,
                            )})`,
                          },
                          {
                            label: labels.forecastTotalPaymentLabel,
                            value: currencyFormat.format(
                              forecastResults.forecastTotalPayment,
                            ),
                          },
                          {
                            label: labels.forecastTotalInterestLabel,
                            value: currencyFormat.format(
                              forecastResults.forecastTotalInterest,
                            ),
                          },
                          {
                            label: labels.forecastOverallRateLabel,
                            value: percentFormat.format(
                              forecastResults.forecastOverallRatePercent / 100,
                            ),
                          },
                        ]
                      : [
                          ...commonRows,
                          {
                            label: labels.interestRateLabel,
                            value: percentFormat.format(
                              (input.type === "fixedUnlinked"
                                ? input.annualInterestRatePercent
                                : 0) / 100,
                            ),
                          },
                          {
                            label: labels.effectiveRateLabel,
                            value: percentFormat.format(
                              nominalAnnualPercentToEffectiveAnnualPercent(
                                input.type === "fixedUnlinked"
                                  ? input.annualInterestRatePercent
                                  : 0,
                              ) / 100,
                            ),
                          },
                          ...(isEqualPrincipal
                            ? [
                                {
                                  label: labels.firstPaymentLabel,
                                  value: currencyFormat.format(
                                    trackSummary.firstPayment,
                                  ),
                                },
                                {
                                  label: labels.lastPaymentLabel,
                                  value: currencyFormat.format(
                                    trackSummary.lastPayment,
                                  ),
                                },
                              ]
                            : [
                                {
                                  label: labels.firstMonthlyPaymentLabel,
                                  value: currencyFormat.format(
                                    trackSummary.monthlyPayment,
                                  ),
                                },
                              ]),
                          {
                            label: labels.totalPayment,
                            value: currencyFormat.format(
                              trackSummary.totalPayment,
                            ),
                          },
                          {
                            label: labels.totalInterest,
                            value: currencyFormat.format(
                              trackSummary.totalInterest,
                            ),
                          },
                        ];

                  return (
                    <div
                      key={index}
                      className="glass-panel rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <h3 className="mb-2 text-sm font-bold text-slate-900">
                        {submitted.inputs.length > 1 && (
                          <span aria-hidden="true" className="me-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ backgroundColor: TRACK_COLORS[index] }} />
                        )}
                        {labels.trackLabel} {index + 1}
                        <span className="font-normal text-slate-500">
                          {" · "}
                          {trackTypeLabels[input.type]}
                          {" · "}
                          {methodLabel}
                        </span>
                      </h3>
                      <dl className="space-y-1 text-sm">
                        {rows.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-baseline justify-between gap-2"
                          >
                            <dt className="text-slate-500">{row.label}</dt>
                            <dd className="text-end font-medium text-slate-900">
                              {row.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <div className="mt-2 border-t border-slate-100 pt-2">
                        <div className="text-xs font-medium text-slate-700">
                          {labels.stabilityTrackLabel}:{" "}
                          <StabilityBadge
                            score={trackStabilityScore(
                              stabilityKeyForTrackType(input.type),
                            )}
                            text={formatStability(
                              trackStabilityScore(
                                stabilityKeyForTrackType(input.type),
                              ),
                            )}
                          />
                        </div>
                        <p className="mt-0.5 text-xs leading-5 text-slate-500">
                          {labels.stabilityDimensionsHelp}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* The schedule is always visible right after the results — there
              is no meaningful content below it, so nothing is collapsed. */}
          <div id="results-schedule" className="scroll-mt-20">
          <AmortizationSchedule
            // Remount on a new calculation or view switch so scroll resets.
            key={`${selectedScheduleId}-${submitted.summary.numberOfPayments}-${submitted.summary.monthlyPayment}-${submitted.summary.totalInterest}`}
            schedule={displayedSchedule}
            rowBases={rowBases}
            labels={labels}
            locale={locale}
            title={scheduleTitle}
            rateColumnHeader={
              displayedIsCombined
                ? labels.weightedRateHeader
                : labels.rateHeader
            }
            notes={scheduleNotes}
            selector={scheduleSelector}
            exportDisabled={resultsAreStale}
          />
          </div>
        </>
      )}

      {/* Compact, audit-friendly freshness of every external data source.
          Each card keeps the observation period, publication/effective
          dates, and check time as SEPARATE, human-formatted facts — never
          a raw ISO timestamp. */}
      <details className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <summary className="cursor-pointer text-xs font-medium text-slate-600">
          {labels.freshnessTitle}
        </summary>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          {labels.freshnessIntro}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <FreshnessCard
            title={labels.freshnessBoiRate}
            rows={[
              {
                label: labels.freshnessValue,
                value: `${marketData.boiRatePercent}%`,
              },
              {
                label: labels.freshnessEffective,
                value: formatDateOnly(marketData.boiRateEffectiveDate, locale),
              },
              {
                label: labels.freshnessObserved,
                value: formatDateOnly(marketData.boiRateObservationDate ?? null, locale),
              },
              {
                label: labels.freshnessChecked,
                value: formatDateTimeIsrael(marketData.marketFetchedAt, locale),
              },
              {
                label: labels.freshnessStatusLabel,
                value: marketData.boiRateIsStale ? labels.freshnessStale : freshnessStatusText(marketData.boiRateStatus, labels),
              },
            ]}
          />
          {marketData.curves.map((curve, index) => {
            const role = classifyCurveFreshnessRole(
              curve.id,
              index,
              drafts,
              market,
            );
            const title =
              role === "used"
                ? labels.freshnessCurveUsed
                : role === "latest"
                  ? labels.freshnessCurveLatest
                  : labels.freshnessCurvePinned;
            return (
              <FreshnessCard
                key={curve.id}
                title={title}
                rows={[
                  {
                    label: labels.freshnessReference,
                    value: curveReferenceLabel(
                      curve as MortgageForecastCurveSnapshot,
                    ),
                  },
                  {
                    label: labels.freshnessPublished,
                    value: formatDateOnly(curve.publicationDate, locale),
                  },
                  {
                    label: labels.freshnessEffective,
                    value: formatDateOnly(curve.effectiveDate, locale),
                  },
                  {
                    label: labels.freshnessChecked,
                    value: formatDateTimeIsrael(curve.fetchedAt, locale),
                  },
                  {
                    label: labels.freshnessStatusLabel,
                    value: freshnessStatusText(curve.status, labels),
                  },
                ]}
                technicalTitle={labels.freshnessTechnicalDetails}
                technical={[{ label: labels.freshnessId, value: curve.id }]}
              />
            );
          })}
          {marketData.makamSnapshots.map((snapshot) => (
            <FreshnessCard
              key={snapshot.id}
              title={labels.freshnessMakam}
              rows={[
                {
                  label: labels.freshnessReference,
                  value: monthYearFormat.format(
                    new Date(
                      Date.UTC(
                        snapshot.referenceYear,
                        snapshot.referenceMonth - 1,
                        1,
                      ),
                    ),
                  ),
                },
                {
                  label: labels.freshnessValue,
                  value: `${Math.round(snapshot.anchorPercent * 10000) / 10000}%`,
                },
                {
                  label: labels.freshnessSource,
                  value: sourceDisplayName(snapshot.sourceId),
                },
                {
                  label: labels.freshnessChecked,
                  value: formatDateTimeIsrael(snapshot.fetchedAt, locale),
                },
                {
                  label: labels.freshnessStatusLabel,
                  value: freshnessStatusText(snapshot.status, labels),
                },
              ]}
            />
          ))}
        </div>
      </details>

      <p className="mt-3 text-sm leading-6 text-slate-500">
        {labels.disclaimer}
      </p>
    </div>
  );
}
