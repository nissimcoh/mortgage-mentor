"use client";

import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { legalLabels } from "@/lib/legal/labels";
import type { Dictionary } from "@/app/[locale]/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import {
  checkMessage,
  combinePayoffFiles,
  fillTemplate,
  formatIsoDate,
  formatMoney,
  missingLoanFields,
  remainingMonths,
  needsReportDate,
  parseNumberInput,
  suggestAnchorSeries,
  prepareForConfirm,
  updateTrackInFile,
  type CombinedLoan,
  type ExistingMortgageMarket,
  type PayoffAnchorSeries,
  type PayoffCheck,
  type PayoffConfirmField,
  type PayoffLoan,
  type PayoffReportFile,
  type PayoffTrack,
  type PayoffVariableRate,
} from "@/lib/payoff-report";
import ExistingMortgageForecast from "./ExistingMortgageForecast";
import ReportGuide from "./ReportGuide";
import { isPdfFile, MAX_PAYOFF_PDF_BYTES } from "@/lib/payoff-report/upload";
import { readReport } from "@/lib/payoff-report/read-client";
import Icon from "./Icon";
import ReportDateField from "./ReportDateField";
import type { ShareContext } from "./share-image/types";

type Labels = Dictionary["payoffPage"];

const MAX_FILES = 10;

type Upload =
  | { id: string; name: string; status: "reading" }
  | { id: string; name: string; status: "done"; file: PayoffReportFile; hadIssues: boolean }
  | { id: string; name: string; status: "error"; error: string; source?: File };

type DoneUpload = Extract<Upload, { status: "done" }>;

export default function PayoffReportUpload({
  locale,
  labels,
  market,
  calculatorLabels,
  onSave,
  hasSaved,
  share,
  comparison,
  initialLoans,
  canRead = true,
}: {
  locale: Locale;
  labels: Labels;
  market: ExistingMortgageMarket;
  calculatorLabels: Dictionary["calculator"];
  /** Saves the confirmed loans to the profile; resolves to an error code or null. */
  onSave: (loans: PayoffLoan[]) => Promise<string | null>;
  /** Whether saving replaces an already-saved mortgage. */
  hasSaved: boolean;
  share?: ShareContext;
  comparison?: React.ComponentProps<typeof ExistingMortgageForecast>["comparison"];
  /** Opens on these loans, ready to edit (the saved mortgage). */
  initialLoans?: PayoffLoan[];
  /** Whether new reports can be read here; without it, only editing. */
  canRead?: boolean;
}) {
  const [uploads, setUploads] = useState<Upload[]>(() => initialLoans
    ? [{ id: "saved", name: labels.savedFileName, status: "done", file: prepareForConfirm({ fileName: labels.savedFileName, loans: initialLoans }), hadIssues: false }]
    : []);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // The loans as confirmed; any edit or upload clears it.
  const [confirmed, setConfirmedLoans] = useState<PayoffLoan[] | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | { error: string }>("idle");
  const clearConfirmation = () => {
    setConfirmedLoans(null);
    setSaveState("idle");
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const fileByDigest = useRef(new Map<string, string>());
  const readers = useRef(new Map<string, AbortController>());
  const [progress, setProgress] = useState<Record<string, number>>({});
  // Leaving the page cancels reads still in flight.
  useEffect(() => {
    const inFlight = readers.current;
    return () => inFlight.forEach((controller) => controller.abort());
  }, []);

  const errorText = (code: string) => Object.hasOwn(labels.errors, code)
    ? labels.errors[code as keyof Labels["errors"]] : labels.errors.generic;

  function setUpload(id: string, upload: Upload) {
    setUploads((current) => current.map((item) => (item.id === id ? upload : item)));
  }

  async function startReading(id: string, source: File) {
    setUpload(id, { id, name: source.name, status: "reading" });
    const error = !isPdfFile(source) ? "not-pdf" : source.size > MAX_PAYOFF_PDF_BYTES ? "too-large" : source.size === 0 ? "empty" : null;
    if (error) {
      setUpload(id, { id, name: source.name, status: "error", error });
      return;
    }
    const controller = new AbortController();
    readers.current.set(id, controller);
    setProgress(current => ({ ...current, [id]: 0 }));
    // Reserve before fetching so simultaneous drops share the duplicate check.
    // IDs live only for the files still listed on this screen.
    if (globalThis.crypto?.subtle && typeof source.arrayBuffer === "function") {
      let digest: string | undefined;
      try {
        const bytes = await crypto.subtle.digest("SHA-256", await source.arrayBuffer());
        digest = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
      } catch {
        // File reading can still work through FormData without a local digest.
      }
      if (controller.signal.aborted) return;
      if (digest) {
        const existing = fileByDigest.current.get(digest);
        if (existing && existing !== id) {
          setUploads((current) => current.filter((item) => item.id !== id));
          readers.current.delete(id);
          setNotice(fillTemplate(labels.duplicateFile, { file: source.name }));
          return;
        }
        fileByDigest.current.set(digest, id);
      }
    }
    // Leaving the page cancels the read; the server passes the cancellation
    // on to the model call, so an abandoned report isn't read in full.
    const result = await readReport(source, controller.signal, percent => {
      setProgress(current => current[id] === percent ? current : { ...current, [id]: percent });
    });
    readers.current.delete(id);
    if (controller.signal.aborted) return;
    setUpload(
      id,
      result.ok
        ? {
            id,
            name: source.name,
            status: "done",
            file: prepareForConfirm({ ...result.file, fileName: source.name }),
            hadIssues: result.issues.length > 0,
          }
        : { id, name: source.name, status: "error", error: result.error,
            source: ["generic", "busy", "api-error", "unavailable"].includes(result.error) ? source : undefined },
    );
  }

  function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    clearConfirmation();
    const room = MAX_FILES - uploads.length;
    const accepted = Array.from(list).slice(0, Math.max(0, room));
    setNotice(
      list.length > accepted.length ? fillTemplate(labels.tooManyFiles, { max: MAX_FILES }) : null,
    );
    const added = accepted.map((source) => ({
      id: `upload-${nextId.current++}`,
      source,
    }));
    setUploads((current) => [
      ...current,
      ...added.map(({ id, source }): Upload => ({ id, name: source.name, status: "reading" })),
    ]);
    // Parallel on purpose: one slow or unreadable file never holds up the rest.
    for (const { id, source } of added) void startReading(id, source);
  }

  function removeUpload(id: string) {
    readers.current.get(id)?.abort();
    readers.current.delete(id);
    clearConfirmation();
    for (const [digest, owner] of fileByDigest.current) {
      if (owner === id) fileByDigest.current.delete(digest);
    }
    setUploads((current) => current.filter((item) => item.id !== id));
  }

  const done = useMemo(() => uploads.filter((item): item is DoneUpload => item.status === "done"), [uploads]);
  const combined = useMemo(() => combinePayoffFiles(done.map((item) => item.file)), [done]);
  const missingCount = useMemo(() => combined.loans.reduce(
    (count, entry) => count + missingLoanFields(entry.loan).length,
    done.reduce((count, item) => count + item.file.loans.filter(needsReportDate).length, 0),
  ), [combined, done]);
  const pending = uploads.filter(item => item.status === "reading").length;
  const reading = pending > 0;
  const noActive = combined.totals.activeTrackCount === 0;

  function editDate(id: string, loanIndex: number, asOfDate: string | null) {
    clearConfirmation();
    setUploads((current) => current.map((item) => {
      if (item.id !== id || item.status !== "done") return item;
      const loans = item.file.loans.map((loan, index) => index === loanIndex ? { ...loan, asOfDate } : loan);
      return { ...item, file: { ...item.file, loans } };
    }));
  }

  function editTrack(entry: CombinedLoan, trackIndex: number, update: (track: PayoffTrack) => PayoffTrack) {
    const target = done[entry.fileIndex];
    clearConfirmation();
    setUploads((current) =>
      current.map((item) =>
        item.id === target.id && item.status === "done"
          ? { ...item, file: updateTrackInFile(item.file, entry.loanIndex, trackIndex, update) }
          : item,
      ),
    );
  }

  // Confirming closes the upload area and the track editors; the bar with
  // "Edit figures" and "Save" stays, above the simulation.
  const confirmBarRef = useRef<HTMLDivElement>(null);
  function confirm() {
    if (reading || missingCount > 0 || noActive) return;
    // Failed files are not part of the confirmed mortgage. Release retry references.
    // Forget their fingerprints too, or adding one again would be refused as a
    // duplicate of a file that is no longer listed.
    const kept = new Set(done.map((item) => item.id));
    for (const [digest, owner] of fileByDigest.current) {
      if (!kept.has(owner)) fileByDigest.current.delete(digest);
    }
    setUploads(done);
    setConfirmedLoans(combined.loans.map((entry) => entry.loan));
    requestAnimationFrame(() => confirmBarRef.current?.focus());
  }

  async function save() {
    if (!confirmed) return;
    setSaveState("saving");
    const error = await onSave(confirmed);
    setSaveState(error === null ? "idle" : { error });
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  }

  return (
    <div className="space-y-6">
      {!confirmed && (<>
      {canRead && <details open={uploads.length === 0} className="glass-panel p-5 sm:p-6">
        <summary className="cursor-pointer text-lg font-semibold text-accent-strong">{labels.reportHelpTitle}</summary>
        <div className="mt-4"><ReportGuide labels={labels} /></div>
      </details>}
      {canRead && <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center rounded-3xl border-2 border-dashed border-accent/60 bg-white px-4 py-8 sm:px-6 sm:py-10 text-center transition-colors ${
          dragging ? "ring-2 ring-accent" : ""
        }`}
      >
        <span aria-hidden="true" className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Icon name="share" size={26} />
        </span>
        <p className="text-xl font-semibold tracking-tight">{labels.dropTitle}</p>
        <p className="mt-2 text-base text-slate-500">{labels.dropHint}</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploads.length >= MAX_FILES}
          className="glass-button mt-5 inline-flex min-h-12 w-full items-center justify-center px-6 font-medium sm:w-auto"
        >
          {labels.chooseFiles}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
        />
        <p className="mt-5 max-w-xl text-sm leading-6 text-slate-600">
          {labels.privacyNote}{" "}
          <Link href={`/${locale}/privacy`} target="_blank" rel="noopener noreferrer" className="underline">
            {legalLabels[locale].privacy}
          </Link>
        </p>
      </div>}

      {notice && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {notice}
        </p>
      )}

      {uploads.length > 0 && (
        <section aria-labelledby="payoff-files-heading">
          <h2 id="payoff-files-heading" className="mb-3 text-lg font-semibold">{labels.filesHeading}</h2>
          {reading && uploads.length > 1 && (
            <p role="status" className="mb-3 text-sm text-slate-600">
              {fillTemplate(labels.uploadProgress, { done: uploads.length - pending, total: uploads.length })}
            </p>
          )}
          <ul className="space-y-2" aria-live="polite">
            {uploads.map((item) => (
              <li key={item.id} className="glass-track flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-32 truncate font-medium" dir="auto">{item.name}</span>
                {item.status === "reading" && (
                  <div className="flex flex-wrap items-center gap-2 text-slate-600">
                    <progress className="h-2 w-24 accent-accent" max={100} aria-label={item.name}
                      value={progress[item.id] === 100 ? undefined : progress[item.id] ?? 0} />
                    {progress[item.id] === 100 ? labels.statusReading : <bdi>{progress[item.id] ?? 0}%</bdi>}
                  </div>
                )}
                {item.status === "done" && (
                  <span className="text-accent">
                    {labels.statusDone}
                    {item.hadIssues && <span className="ms-2 text-amber-700">{labels.issuesNotice}</span>}
                  </span>
                )}
                {item.status === "error" && (
                  <span className="flex items-center gap-3 text-red-700">
                    {labels.statusError}: {errorText(item.error)}
                    {item.source && (
                      <button type="button" className="underline" onClick={() => item.source && void startReading(item.id, item.source)}>
                        {labels.retry}
                      </button>
                    )}
                  </span>
                )}
                <button
                    type="button"
                    onClick={() => removeUpload(item.id)}
                    className="grid size-11 place-items-center rounded-full text-slate-600 hover:bg-black/5"
                    aria-label={fillTemplate(labels.removeFile, { file: item.name })}
                  >
                    <Icon name="close" size={16} />
                </button>
                {item.status === "done" && (
                  <div className="mt-2 grid w-full gap-3 sm:grid-cols-2">
                    {item.file.loans.map((loan, index) => (
                      <ReportDateField key={index} loan={loan} index={index} labels={labels}
                        onChange={(date) => editDate(item.id, index, date)} />
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      </>)}

      {combined.loans.length > 0 && (
        <>
          <Summary labels={labels} locale={locale} combined={combined} />
          {!confirmed && <h2 className="text-xl font-semibold">{labels.reviewTitle}</h2>}
          {!confirmed && combined.loans.map((entry) => (
            <LoanCard
              key={`${done[entry.fileIndex]?.id}-${entry.loanIndex}`}
              entry={entry}
              labels={labels}
              locale={locale}
              onEdit={(trackIndex, update) => editTrack(entry, trackIndex, update)}
            />
          ))}

          <div ref={confirmBarRef} tabIndex={-1} className="glass-panel flex scroll-mt-20 flex-wrap items-center gap-4 px-6 py-5">
            {confirmed ? (
              <div className="flex-1">
                <p className="text-lg font-semibold text-accent">{labels.confirmedTitle}</p>
                <p className="mt-1 text-sm text-slate-500">{labels.confirmedBody}</p>
              </div>
            ) : (
              <p className="flex-1 text-sm text-slate-500" role="status">
                {reading
                  ? labels.confirmWaiting
                  : noActive ? labels.noActive
                  : missingCount > 0
                    ? fillTemplate(labels.confirmBlocked, { count: missingCount })
                    : null}
              </p>
            )}
            {confirmed ? (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={saveState === "saving"} onClick={() => clearConfirmation()} className="glass-secondary inline-flex min-h-11 items-center px-5 text-sm font-medium">
                  {labels.editAgain}
                </button>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saveState === "saving"}
                  className="glass-button inline-flex min-h-11 items-center px-6 text-[15px] font-medium"
                >
                  {saveState === "saving" ? labels.saving : hasSaved ? labels.saveReplaceButton : labels.saveButton}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={confirm}
                disabled={reading || missingCount > 0 || noActive}
                className="glass-button inline-flex min-h-11 items-center px-6 text-[15px] font-medium"
              >
                {labels.confirmButton}
              </button>
            )}
          </div>
          {typeof saveState === "object" && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {saveState.error === "unauthenticated" ? labels.errors.unauthenticated
                : saveState.error === "changed" ? labels.repairDateChanged : labels.saveError}
            </p>
          )}
          {confirmed && (
            <ExistingMortgageForecast
              loans={confirmed}
              comparison={comparison}
              market={market}
              labels={labels}
              calculatorLabels={calculatorLabels}
              locale={locale}
              share={share}
            />
          )}
        </>
      )}
    </div>
  );
}

function Summary({
  labels,
  locale,
  combined,
}: {
  labels: Labels;
  locale: Locale;
  combined: ReturnType<typeof combinePayoffFiles>;
}) {
  const { totals, asOfDates, skipped } = combined;
  const stats: [string, string][] = [
    [labels.summaryToSettle, totals.totalToSettle === null ? labels.incompleteReportAmount : formatMoney(totals.totalToSettle, locale)],
    [labels.summaryMonthly, totals.monthlyPayment === null ? labels.incompleteReportAmount : formatMoney(totals.monthlyPayment, locale)],
    [labels.summaryFees, totals.fees === null ? labels.incompleteReportAmount : formatMoney(totals.fees, locale)],
    [labels.summaryActiveTracks, String(totals.activeTrackCount)],
  ];
  return (
    <section aria-labelledby="payoff-summary-heading" className="glass-hero px-6 py-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="payoff-summary-heading" className="text-lg font-semibold">{labels.summaryHeading}</h2>
        {asOfDates.length === 1 && (
          <span className="text-sm text-slate-500">{fillTemplate(labels.summaryAsOf, { date: formatIsoDate(asOfDates[0]) })}</span>
        )}
      </div>
      <dl className="grid gap-4 min-[400px]:grid-cols-2 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums tracking-tight sm:text-xl" dir="auto">{value}</dd>
          </div>
        ))}
      </dl>
      {asOfDates.length > 1 && (
        <p className="mt-4 text-sm text-amber-800">
          {fillTemplate(labels.multipleDatesNotice, { dates: asOfDates.map(formatIsoDate).join(", ") })}
        </p>
      )}
      {skipped.map((skip, index) => (
        <p key={index} className="mt-2 text-sm text-slate-500">
          {fillTemplate(skip.reason === "duplicate" ? labels.skippedDuplicate : labels.skippedOlder, {
            file: skip.fileName,
            loan: skip.loanNumber,
          })}
        </p>
      ))}
    </section>
  );
}

function CheckList({ checks, labels, locale }: { checks: PayoffCheck[]; labels: Labels; locale: Locale }) {
  if (checks.length === 0) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-medium">{labels.checksHeading}</p>
      <ul className="mt-1 list-disc space-y-1 ps-5">
        {checks.map((check, index) => (
          <li key={`${check.code}-${index}`}>{checkMessage(check, labels.checks, locale)}</li>
        ))}
      </ul>
    </div>
  );
}

function LoanCard({
  entry,
  labels,
  locale,
  onEdit,
}: {
  entry: CombinedLoan;
  labels: Labels;
  locale: Locale;
  onEdit: (trackIndex: number, update: (track: PayoffTrack) => PayoffTrack) => void;
}) {
  const { loan, checks } = entry;
  const missing = missingLoanFields(loan);
  const active = loan.tracks.map((track, index) => ({ track, index, months: remainingMonths(loan, track) })).filter(({ track }) => track.status === "active");
  const closed = loan.tracks.map((track, index) => ({ track, index })).filter(({ track }) => track.status === "closed");
  const trackName = (track: PayoffTrack, index: number) =>
    track.label ?? fillTemplate(labels.trackDefault, { n: index + 1 });

  return (
    <section className="glass-panel wrap-anywhere px-3 py-5 sm:px-6">
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {loan.loanNumber ? (
            <>
              {fillTemplate(labels.loanHeading, { number: "" })}
              <span dir="ltr" className="tabular-nums">{loan.loanNumber}</span>
            </>
          ) : (
            labels.loanWithoutNumber
          )}
        </h2>
        <span className="text-sm text-slate-500" dir="auto">
          {[loan.bankName, fillTemplate(labels.loanFrom, { file: entry.fileName })].filter(Boolean).join(" · ")}
        </span>
      </header>

      <CheckList checks={checks.filter((check) => check.trackIndex === null)} labels={labels} locale={locale} />

      <div className="mt-4 space-y-4">
        {active.map(({ track, index, months }) => (
          <div key={index} className="glass-track px-4 py-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{trackName(track, index)}</h3>
              {months !== null && (
                <span className="text-sm font-medium text-accent">
                  {fillTemplate(labels.remainingMonths, { count: months })}
                </span>
              )}
            </div>
            <TrackFields
              track={track}
              labels={labels}
              missing={missing.filter((item) => item.trackIndex === index).map((item) => item.field)}
              onChange={(update) => onEdit(index, update)}
            />
            <div className="mt-3">
              <CheckList checks={checks.filter((check) => check.trackIndex === index)} labels={labels} locale={locale} />
            </div>
          </div>
        ))}
      </div>

      {closed.length > 0 && (
        <details className="mt-4 text-sm text-slate-500">
          <summary className="cursor-pointer">{fillTemplate(labels.closedTracks, { count: closed.length })}</summary>
          <ul className="mt-2 space-y-1 ps-4">
            {closed.map(({ track, index }) => (
              <li key={index}>
                {fillTemplate(labels.closedTrackLine, { label: trackName(track, index), date: formatIsoDate(track.endDate) })}
              </li>
            ))}
          </ul>
          <CheckList checks={checks.filter((check) => closed.some(({ index }) => index === check.trackIndex))} labels={labels} locale={locale} />
        </details>
      )}
    </section>
  );
}

function TrackFields({
  track,
  labels,
  missing,
  onChange,
}: {
  track: PayoffTrack;
  labels: Labels;
  missing: PayoffConfirmField[];
  onChange: (update: (track: PayoffTrack) => PayoffTrack) => void;
}) {
  const isMissing = (field: PayoffConfirmField) => missing.includes(field);
  const setBalance = (key: keyof PayoffTrack["balance"]) => (value: number | null) =>
    onChange((current) => ({ ...current, balance: { ...current.balance, [key]: value } }));
  const variable: PayoffVariableRate = track.variable ?? {
    marginPercent: null,
    anchorText: null,
    resetFrequencyMonths: null,
    nextResetDate: null,
    originalRatePercent: null,
  };
  const setVariable = (patch: Partial<PayoffVariableRate>) =>
    onChange((current) => ({
      ...current,
      variable: { ...(current.variable ?? variable), ...patch },
    }));
  const suggested = suggestAnchorSeries(track);

  return (
    <div className="glass-form grid gap-x-4 gap-y-3 sm:grid-cols-3">
      <SelectField
        label={labels.fields.rateType}
        value={track.rateType}
        options={labels.options.rateType}
        choose={labels.options.choose}
        missing={isMissing("rateType") ? labels.missingField : null}
        onChange={(rateType) => onChange((current) => withAnchorSuggestion({ ...current, rateType: rateType ?? "unknown" }))}
      />
      <SelectField
        label={labels.fields.linkage}
        value={track.linkage}
        options={labels.options.linkage}
        choose={labels.options.choose}
        missing={isMissing("linkage") ? labels.missingField : null}
        onChange={(linkage) => onChange((current) => withAnchorSuggestion({ ...current, linkage: linkage ?? "unknown" }))}
      />
      <SelectField
        label={labels.fields.repaymentMethod}
        value={track.repaymentMethod}
        options={labels.options.repaymentMethod}
        choose={labels.options.choose}
        missing={isMissing("repaymentMethod") ? labels.missingField : null}
        onChange={(method) => onChange((current) => ({ ...current, repaymentMethod: method ?? "unknown" }))}
      />
      <NumberField
        label={labels.fields.annualRatePercent}
        value={track.annualRatePercent}
        missing={isMissing("annualRatePercent") ? labels.invalidRate : null}
        onChange={(value) => onChange((current) => ({ ...current, annualRatePercent: value }))}
      />
      <NumberField
        label={labels.fields.monthlyPayment}
        value={track.monthlyPayment}
        missing={isMissing("monthlyPayment") ? labels.missingField : null}
        onChange={(value) => onChange((current) => ({ ...current, monthlyPayment: value }))}
      />
      <DateField
        label={labels.fields.endDate}
        value={track.endDate}
        missing={isMissing("endDate") ? labels.invalidTerm : null}
        onChange={(value) => onChange((current) => ({ ...current, endDate: value }))}
      />
      <NumberField
        label={labels.fields.principal}
        value={track.balance.principal}
        missing={isMissing("principal") ? labels.invalidBalance : null}
        onChange={setBalance("principal")}
      />
      {(track.linkage === "cpi" || track.balance.indexation !== null) && (
        <NumberField label={labels.fields.indexation} value={track.balance.indexation} onChange={setBalance("indexation")} />
      )}
      <NumberField label={labels.fields.accruedInterest} value={track.balance.accruedInterest} onChange={setBalance("accruedInterest")} />
      <NumberField
        label={labels.fields.feesTotal}
        value={track.fees.total}
        onChange={(value) => onChange((current) => ({ ...current, fees: { ...current.fees, total: value } }))}
      />
      <NumberField label={labels.fields.totalToSettle} value={track.balance.totalToSettle} onChange={setBalance("totalToSettle")} />

      {track.rateType === "variable" && (
        <>
          <div className="sm:col-span-3 mt-1 border-t border-black/5 pt-3" />
          <div className="sm:col-span-3">
            <SelectField
              label={labels.fields.anchorSeries}
              value={variable.anchorSeries ?? "unknown"}
              options={labels.options.anchorSeries}
              choose={labels.options.choose}
              missing={isMissing("anchorSeries") ? labels.missingField : null}
              onChange={(series) => setVariable({ anchorSeries: (series as PayoffAnchorSeries | null) ?? null })}
              hint={[
                variable.anchorText ? fillTemplate(labels.anchorPrinted, { text: variable.anchorText }) : null,
                suggested !== null && variable.anchorSeries === suggested ? labels.anchorSuggested : null,
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </div>
          <NumberField
            label={labels.fields.marginPercent}
            value={variable.marginPercent}
            missing={isMissing("marginPercent") ? labels.missingField : null}
            onChange={(value) => setVariable({ marginPercent: value })}
          />
          <NumberField
            label={labels.fields.resetFrequencyMonths}
            value={variable.resetFrequencyMonths}
            missing={isMissing("resetFrequencyMonths") ? labels.missingField : null}
            onChange={(value) =>
              onChange((current) =>
                withAnchorSuggestion({ ...current, variable: { ...(current.variable ?? variable), resetFrequencyMonths: value } }),
              )
            }
          />
          <DateField
            label={labels.fields.nextResetDate}
            value={variable.nextResetDate}
            missing={isMissing("nextResetDate") ? labels.missingField : null}
            onChange={(value) => setVariable({ nextResetDate: value })}
          />
        </>
      )}
    </div>
  );
}

/** Once the facts behind a suggestion are known, offer it; never override a choice. */
function withAnchorSuggestion(track: PayoffTrack): PayoffTrack {
  if (track.rateType !== "variable" || track.variable?.anchorSeries != null) return track;
  const suggestion = suggestAnchorSeries(track);
  return suggestion === null || track.variable === null
    ? track
    : { ...track, variable: { ...track.variable, anchorSeries: suggestion } };
}

function Field({
  label,
  missing,
  hint,
  children,
}: {
  label: string;
  missing?: string | null;
  hint?: string;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = missing ?? (hint || null);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
      {children(id, note ? noteId : undefined)}
      {note && (
        <p id={noteId} className={`mt-1 text-xs ${missing ? "text-red-700" : "text-slate-500"}`}>{note}</p>
      )}
    </div>
  );
}

function NumberField({
  label,
  value,
  missing,
  onChange,
}: {
  label: string;
  value: number | null;
  missing?: string | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <Field label={label} missing={missing}>
      {(id, describedBy) => (
        <input
          // Remount when the stored value changes so the field shows it.
          key={String(value)}
          id={id}
          type="text"
          inputMode="decimal"
          dir="ltr"
          defaultValue={value === null ? "" : String(value)}
          aria-invalid={missing ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full border px-3 tabular-nums ${missing ? "border-red-400" : ""}`}
          onBlur={(event) => {
            const parsed = parseNumberInput(event.target.value);
            if (parsed === undefined) event.target.value = value === null ? "" : String(value);
            else if (parsed !== value) onChange(parsed);
          }}
        />
      )}
    </Field>
  );
}

function DateField({
  label,
  value,
  missing,
  onChange,
}: {
  label: string;
  value: string | null;
  missing?: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <Field label={label} missing={missing}>
      {(id, describedBy) => (
        <input
          id={id}
          type="date"
          dir="ltr"
          value={value ?? ""}
          aria-invalid={missing ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full border px-3 ${missing ? "border-red-400" : ""}`}
          onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
        />
      )}
    </Field>
  );
}

function SelectField<T extends string>({
  label,
  value,
  options,
  choose,
  missing,
  hint,
  onChange,
}: {
  label: string;
  value: T | "unknown";
  options: Record<T, string>;
  choose: string;
  missing?: string | null;
  hint?: string;
  onChange: (value: T | null) => void;
}) {
  return (
    <Field label={label} missing={missing} hint={hint}>
      {(id, describedBy) => (
        <select
          id={id}
          value={value}
          aria-invalid={missing ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full border px-3 ${missing ? "border-red-400" : ""}`}
          onChange={(event) => onChange(event.target.value === "unknown" ? null : (event.target.value as T))}
        >
          <option value="unknown">{choose}</option>
          {(Object.entries(options) as [T, string][]).map(([key, text]) => (
            <option key={key} value={key}>{text}</option>
          ))}
        </select>
      )}
    </Field>
  );
}
