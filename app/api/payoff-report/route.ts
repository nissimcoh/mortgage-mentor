import { isQuotaClaim, readQuotaLimits } from "@/lib/payoff-report/quota";
import { readBoundedForm, readPayoffUpload } from "@/lib/payoff-report/upload";
import { createClient } from "@/lib/supabase/server";

/**
 * POST one payoff-report PDF (multipart field `file`) and get back the
 * figures read from it, for the user to confirm. Signed-in users only.
 * The file is read in memory, sent to the model and dropped; nothing is
 * stored and its contents are never logged. Clients send several files as
 * parallel requests, so one unreadable file does not fail the others.
 *
 * Each read is claimed against daily per-user and site-wide limits first
 * (see quota.ts); without a successful claim the model is never called.
 *
 * Responses: { ok: true, file, issues } or { ok: false, error }.
 */

// Reading a report usually takes the model up to ~30 seconds; one with many
// tracks, or a second read of the whole file, takes longer. Must stay a
// literal: Next.js reads it statically.
export const maxDuration = 120;
/** Give up before the platform kills the function, so the browser gets an
 * error it can offer to retry instead of a dropped connection. */
const READ_DEADLINE_MS = 110_000;

const headers = { "Cache-Control": "private, no-store" };

function failure(error: string, status: number) {
  return Response.json({ ok: false, error }, { status, headers });
}

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return failure("unavailable", 503);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return failure("unauthenticated", 401);

  if (request.headers.get("sec-fetch-site") === "cross-site") return failure("bad-request", 403);
  let form: FormData | null;
  try {
    form = await readBoundedForm(request);
  } catch {
    return failure("bad-request", 400);
  }
  if (!form) return failure("too-large", 413);
  const upload = await readPayoffUpload(form);
  if (!upload.ok) {
    return failure(upload.error, upload.error === "too-large" ? 413 : upload.error === "not-pdf" ? 415 : 400);
  }

  // Claimed only for a valid PDF, right before the paid call. Any failure
  // to check (e.g. the migration not applied yet) blocks the read.
  const limits = readQuotaLimits(process.env);
  const { data: claim, error: claimError } = await supabase.rpc("claim_payoff_report_read", {
    user_limit: limits.user,
    site_limit: limits.site,
  });
  if (claimError || !isQuotaClaim(claim)) {
    console.error("payoff-report quota check failed", claimError?.code ?? "unexpected-answer");
    return failure("unavailable", 503);
  }
  if (claim === "unauthenticated") return failure("unauthenticated", 401);
  if (claim === "user-limit") return failure("quota", 429);
  if (claim === "site-limit") return failure("site-quota", 429);

  const { extractPayoffReport } = await import("@/lib/payoff-report/extract");
  const result = await extractPayoffReport({
    pdf: upload.pdf,
    fileName: "report.pdf",
    apiKey,
    model: process.env.PAYOFF_REPORT_MODEL,
    // The visitor leaving cancels the paid call too (vercel.json opts this
    // route in to cancellation; without that the signal never fires there).
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(READ_DEADLINE_MS)]),
  });
  if (!result.ok) {
    // Error code and upstream status only: never the document or the answer.
    console.error("payoff-report extraction failed", result.error, result.status ?? "");
    const status = result.error === "busy" ? 503 : result.error === "api-error" ? 502 : 422;
    return failure(result.error, status);
  }
  // Sizes and token counts only, to watch the cost per report.
  console.info("payoff-report read", {
    model: result.model,
    pages: `${result.usage.pagesSent ?? "?"}/${result.usage.totalPages ?? "?"}`,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
  });
  return Response.json({ ok: true, file: result.file, issues: result.issues }, { headers });
}
