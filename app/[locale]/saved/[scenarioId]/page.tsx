import { brandName } from "@/lib/brand";
import { TRACK_COLORS } from "@/lib/ui/track-colors";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Dictionary } from "@/app/[locale]/dictionaries";
import {
  parseDecimalRate,
  parseSignedDecimal,
  parseWholeAmount,
} from "@/lib/forms/numeric";
import { formatDateOnly } from "@/lib/forms/dates";
import { isValidLocale, type Locale } from "@/lib/i18n/config";
import { paymentMonthParts, stabilityLevel } from "@/lib/mortgage";
import {
  applyTracksToQuery,
  type TrackDraft,
} from "@/lib/mortgage/scenario-form";
import {
  isUuidLike,
  isValidResultSnapshot,
  validateInputPayload,
} from "@/lib/scenarios/payload";
import { createClient } from "@/lib/supabase/server";
import StabilityMeter from "@/components/StabilityMeter";
import { getDictionary } from "../../dictionaries";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; scenarioId: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();

  const dict = await getDictionary(locale);
  // Deliberately generic (not the scenario's own name) — keeps a
  // per-user, auth-protected page's title from leaking into browser
  // history/tab titles.
  return {
    title: `${dict.nav.saved} | ${brandName(locale)}`,
    description: dict.scenarioDetailPage.snapshotNote,
  };
}

/** Shared shell for the not-found / load-error / invalid-data states —
 * all three are "can't show the real page" cases and share one layout. */
function StatusMessage({
  locale,
  backLabel,
  title,
  body,
}: {
  locale: Locale;
  backLabel: string;
  title: string;
  body: string;
}) {
  return (
    <main className="bg-transparent text-slate-900">
      <section className="mx-auto max-w-2xl px-6 pt-10 pb-16 sm:pt-12">
        <Link
          href={`/${locale}/saved`}
          className="inline-flex items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900"
        >
          {backLabel}
        </Link>
        <h1 className="mt-4 mb-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </h1>
        <p className="mt-1 text-base leading-7 text-slate-600">{body}</p>
      </section>
    </main>
  );
}

function trackTypeLabel(
  trackType: string,
  labels: Dictionary["calculator"],
): string {
  switch (trackType) {
    case "fixedUnlinked":
      return labels.trackTypeFixedUnlinked;
    case "prime":
      return labels.trackTypePrime;
    case "variableGovernmentBond":
      return labels.trackTypeGovernmentBond;
    case "variableMakam":
      return labels.trackTypeMakam;
    case "fixedLinked":
      return labels.trackTypeFixedLinked;
    case "variableLinked":
      return labels.trackTypeVariableLinked;
    default:
      return trackType;
  }
}

const RESET_PERIOD_LABEL_KEY: Record<
  string,
  keyof Pick<
    Dictionary["calculator"],
    | "resetEvery2Years"
    | "resetEvery2HalfYears"
    | "resetEvery3Years"
    | "resetEvery5Years"
    | "resetEvery7Years"
    | "resetEvery10Years"
  >
> = {
  "24": "resetEvery2Years",
  "30": "resetEvery2HalfYears",
  "36": "resetEvery3Years",
  "60": "resetEvery5Years",
  "84": "resetEvery7Years",
  "120": "resetEvery10Years",
};

/** Mirrors the option labels MortgageTrackCard shows for each track type. */
function forecastOrInflationModeLabel(
  mode: string,
  labels: Dictionary["calculator"],
  isInflation: boolean,
  isVariableLinked: boolean,
): string | null {
  const table = isInflation
    ? {
        official: labels.inflationModeOfficial,
        constant: labels.inflationModeConstant,
        stress: labels.inflationModeStress,
      }
    : {
        official: labels.forecastModeOfficial,
        constant: isVariableLinked
          ? labels.linkedForecastModeConstant
          : labels.forecastModeConstant,
        stress: labels.forecastModeStress,
      };
  return (table as Record<string, string | undefined>)[mode] ?? null;
}

interface TrackRow {
  label: string;
  value: string;
}

/**
 * Human-readable rows for one stored TrackDraft — reads only what was
 * actually saved (input_payload), never recomputes a forecast/payment.
 * Every field is parsed defensively; a value that doesn't parse falls
 * back to the raw stored string rather than hiding the row or crashing.
 */
function trackRows(
  track: TrackDraft,
  labels: Dictionary["calculator"],
  wholeCurrencyFormat: Intl.NumberFormat,
  percentFormat: Intl.NumberFormat,
  numberFormat: Intl.NumberFormat,
): TrackRow[] {
  const isVariableStyle = track.trackType !== "fixedUnlinked";
  const isInflation = track.trackType === "fixedLinked";
  const isVariableLinked = track.trackType === "variableLinked";

  const amountValue = parseWholeAmount(track.amount);
  const rows: TrackRow[] = [
    {
      label: labels.trackAmountLabel,
      value:
        amountValue !== null
          ? wholeCurrencyFormat.format(amountValue)
          : track.amount || "—",
    },
  ];

  const years = Number(track.years);
  if (track.years !== "" && Number.isFinite(years)) {
    rows.push({
      label: labels.yearsLabel,
      value:
        years === 1
          ? labels.yearSingular
          : `${numberFormat.format(years)} ${labels.yearsPlural}`,
    });
  }

  const rateRaw = isVariableStyle ? track.currentRatePercent : track.ratePercent;
  const rateValue = parseDecimalRate(rateRaw);
  rows.push({
    label: isVariableStyle ? labels.primeOfferedRateLabel : labels.interestRateLabel,
    value: rateValue !== null ? percentFormat.format(rateValue / 100) : rateRaw || "—",
  });

  rows.push({
    label: labels.repaymentMethodLabel,
    value:
      track.repaymentMethod === "equalPrincipal"
        ? labels.repaymentMethodEqualPrincipal
        : labels.repaymentMethodSpitzer,
  });

  if (track.trackType === "variableGovernmentBond" || isVariableLinked) {
    const resetKey = RESET_PERIOD_LABEL_KEY[track.resetPeriodMonths];
    rows.push({
      label: labels.resetPeriodLabel,
      value: resetKey ? labels[resetKey] : track.resetPeriodMonths || "—",
    });
  }

  if (isVariableStyle) {
    const modeLabel = forecastOrInflationModeLabel(
      track.forecastMode,
      labels,
      isInflation,
      isVariableLinked,
    );
    if (modeLabel) {
      rows.push({
        label: isInflation
          ? labels.inflationModeLabel
          : isVariableLinked
            ? labels.linkedForecastModeLabel
            : labels.forecastModeLabel,
        value: modeLabel,
      });
    }
    if (track.forecastMode === "stress") {
      // The stored value is already signed exactly as the user typed it
      // (e.g. "+1" or "-0.5") — parseSignedDecimal only gates whether the
      // row is worth showing at all, the raw string is what's displayed.
      // Variable CPI-linked tracks carry both a rate and an inflation shift.
      const shifts = [
        ...(isInflation ? [] : [{ label: labels.stressShiftLabel, raw: track.stressShift }]),
        ...(isInflation || isVariableLinked
          ? [{ label: labels.inflationStressShiftLabel, raw: track.inflationStressShift }]
          : []),
      ];
      for (const shift of shifts) {
        if (parseSignedDecimal(shift.raw) !== null) {
          rows.push({ label: shift.label, value: shift.raw });
        }
      }
    }
  }

  return rows;
}

export default async function ScenarioDetailPage({
  params,
}: {
  params: Promise<{ locale: string; scenarioId: string }>;
}) {
  const { locale, scenarioId } = await params;
  if (!isValidLocale(locale)) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/${locale}/signin?next=${encodeURIComponent(`/${locale}/saved/${scenarioId}`)}`,
    );
  }

  const dict = await getDictionary(locale);

  // A syntactically malformed id can never match a real row — treat it
  // the same as "not found" instead of sending it to a uuid-typed column
  // and risking a raw Postgres type error.
  if (!isUuidLike(scenarioId)) {
    return (
      <StatusMessage
        locale={locale}
        backLabel={dict.scenarioDetailPage.backToSavedLabel}
        title={dict.scenarioDetailPage.notFoundTitle}
        body={dict.savedPage.notFoundMessage}
      />
    );
  }

  // RLS's "select own scenarios" policy is the real ownership boundary;
  // .eq("user_id", ...) is the normal, expected app-level filter on top
  // of it. Whether the row doesn't exist or belongs to someone else, the
  // result is identically an empty read — never distinguished to the user.
  const { data: row, error } = await supabase
    .from("mortgage_scenarios")
    .select(
      "id, name, input_payload, result_snapshot, calculated_at, updated_at",
    )
    .eq("id", scenarioId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[saved detail] failed to load scenario:", {
      code: error.code,
      message: error.message,
      hint: error.hint,
    });
    return (
      <StatusMessage
        locale={locale}
        backLabel={dict.scenarioDetailPage.backToSavedLabel}
        title={dict.scenarioDetailPage.notFoundTitle}
        body={dict.savedPage.loadErrorMessage}
      />
    );
  }

  if (!row) {
    return (
      <StatusMessage
        locale={locale}
        backLabel={dict.scenarioDetailPage.backToSavedLabel}
        title={dict.scenarioDetailPage.notFoundTitle}
        body={dict.savedPage.notFoundMessage}
      />
    );
  }

  const payload = validateInputPayload(row.input_payload);
  const resultSnapshot = isValidResultSnapshot(row.result_snapshot)
    ? row.result_snapshot
    : null;

  if (!payload || !resultSnapshot) {
    return (
      <StatusMessage
        locale={locale}
        backLabel={dict.scenarioDetailPage.backToSavedLabel}
        title={dict.scenarioDetailPage.notFoundTitle}
        body={dict.savedPage.invalidScenarioMessage}
      />
    );
  }

  // Only the lookup key crosses into the URL — the calculator re-derives
  // the trusted name/updatedAt itself via a fresh, RLS-scoped server read
  // (see calculator/page.tsx's resolveEditContext), never from this URL.
  const editQuery = applyTracksToQuery(new URLSearchParams(), payload.tracks);
  editQuery.set("savedScenarioId", row.id);
  const editHref = `/${locale}/calculator?${editQuery.toString()}`;

  const intlLocale = locale === "he" ? "he-IL" : "en-US";
  const currencyFormat = new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "ILS",
    maximumFractionDigits: 2,
  });
  const wholeCurrencyFormat = new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "ILS",
    maximumFractionDigits: 0,
  });
  const percentFormat = new Intl.NumberFormat(intlLocale, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const numberFormat = new Intl.NumberFormat(intlLocale);
  const monthParts = paymentMonthParts(resultSnapshot.highestPaymentMonth);
  const highestPaymentMonthText = dict.calculator.maxMonthTemplate
    .replace("{m}", numberFormat.format(monthParts.month))
    .replace("{y}", numberFormat.format(monthParts.year))
    .replace("{my}", numberFormat.format(monthParts.monthOfYear));

  const stabilityLevelLabels: Record<string, string> = {
    veryHigh: dict.calculator.stabilityVeryHigh,
    high: dict.calculator.stabilityHigh,
    medium: dict.calculator.stabilityMedium,
    low: dict.calculator.stabilityLow,
    veryLow: dict.calculator.stabilityVeryLow,
  };

  return (
    <main className="bg-transparent text-slate-900">
      <section className="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6 sm:pt-14">
        <Link
          href={`/${locale}/saved`}
          className="inline-flex items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900"
        >
          {dict.scenarioDetailPage.backToSavedLabel}
        </Link>

        <h1 className="mt-4 mb-2 break-words text-3xl font-semibold tracking-tight sm:text-5xl">
          {row.name}
        </h1>
        <p className="mb-6 text-sm text-slate-500">
          {dict.savedPage.cardUpdatedLabel} {formatDateOnly(row.updated_at, locale)}
          {" · "}
          {dict.scenarioDetailPage.calculatedAtLabel}{" "}
          {formatDateOnly(row.calculated_at, locale)}
        </p>

        {/* Hero: mirrors the calculator's own hero panel for visual
            consistency between "what I calculated" and "what I saved". */}
        <div className="glass-hero p-6 sm:p-9">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium text-slate-600">
                {dict.savedPage.cardFirstPaymentLabel}
              </div>
              <div className="mt-2 text-5xl font-semibold leading-none tracking-tight text-slate-900 tabular-nums sm:text-7xl">
                {currencyFormat.format(resultSnapshot.firstPayment)}
              </div>
            </div>
            <StabilityMeter
              score={resultSnapshot.stabilityScore}
              levelLabel={
                stabilityLevelLabels[stabilityLevel(resultSnapshot.stabilityScore)]
              }
              accessibleLabel={dict.savedPage.cardStabilityLabel}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href={editHref}
            className="glass-button inline-flex min-h-11 items-center px-6 text-[15px] font-medium text-white"
          >
            {dict.scenarioDetailPage.editInCalculatorButton}
          </Link>
          <Link
            href={`/${locale}/compare?mix=${row.id}`}
            className="glass-secondary inline-flex min-h-11 items-center px-6 text-[15px] font-medium"
          >
            {dict.scenarioDetailPage.compareButton}
          </Link>
        </div>

        <dl className="glass-panel mt-6 grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4 sm:p-7">
          <div>
            <dt className="text-xs text-slate-500">
              {dict.savedPage.cardHighestPaymentLabel}
            </dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {currencyFormat.format(resultSnapshot.highestPayment)}
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500">
              {highestPaymentMonthText}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">
              {dict.calculator.forecastTotalPaymentLabel}
            </dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {currencyFormat.format(resultSnapshot.forecastTotalPaid)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">
              {dict.calculator.financingCostLabel}
            </dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {currencyFormat.format(resultSnapshot.totalInterestOrFinancingCost)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">
              {dict.savedPage.cardAmountLabel}
            </dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {wholeCurrencyFormat.format(resultSnapshot.totalPrincipal)}
            </dd>
          </div>
        </dl>

        <p className="mt-4 text-sm leading-6 text-slate-600">
          {dict.scenarioDetailPage.snapshotNote}
        </p>

        <h2 className="mt-10 mb-4 text-2xl font-semibold tracking-tight">
          {dict.calculator.perTrackResultsTitle}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          {payload.tracks.map((track, index) => (
            <div
              key={track.id}
              className="glass-panel p-5 sm:p-6"
            >
              <p className="mb-3 flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900">
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: TRACK_COLORS[index] }} />
                {dict.calculator.trackLabel} {index + 1} —{" "}
                {trackTypeLabel(track.trackType, dict.calculator)}
              </p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                {trackRows(
                  track,
                  dict.calculator,
                  wholeCurrencyFormat,
                  percentFormat,
                  numberFormat,
                ).map((row) => (
                  <div key={row.label}>
                    <dt className="text-slate-500">{row.label}</dt>
                    <dd className="font-medium text-slate-900">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
