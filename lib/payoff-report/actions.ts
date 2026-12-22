"use server";

import { createClient } from "../supabase/server";
import { parsePayoffReportFile } from "./parse";
import { needsReportDate, missingLoanFields } from "./confirm";

/**
 * Save and delete the signed-in user's current mortgage (the loans
 * confirmed on /my-mortgage). The caller's own session is used, never a
 * service key; RLS's owner-only policies are the real boundary, with the
 * user_id filters as defense in depth. Errors come back as a small code,
 * never as a raw database message.
 */

export type MyMortgageError = "unauthenticated" | "invalid" | "failed" | "changed";

export async function saveMyMortgage(
  loans: unknown,
  expectedUpdatedAt?: string,
): Promise<{ ok: true; updatedAt: string } | { ok: false; error: MyMortgageError }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "unauthenticated" };

  // Server actions accept anything from the browser: the concurrency token
  // must be the timestamp string the page was given, never an object or a
  // filter fragment.
  if (expectedUpdatedAt !== undefined &&
      (typeof expectedUpdatedAt !== "string" || expectedUpdatedAt.length > 64 || !Number.isFinite(Date.parse(expectedUpdatedAt)))) {
    return { ok: false, error: "invalid" };
  }

  if (!Array.isArray(loans) || loans.length > 20 ||
      loans.some(loan => !Array.isArray(loan?.tracks) || loan.tracks.length > 100)) {
    return { ok: false, error: "invalid" };
  }
  const parsed = parsePayoffReportFile({ loans }, "confirmed", "confirmed");
  if (!parsed.ok || parsed.issues.length) return { ok: false, error: "invalid" };
  const valid = parsed.file.loans;
  if (valid.some(loan => needsReportDate(loan) || missingLoanFields(loan).length)) {
    return { ok: false, error: "invalid" };
  }
  const asOfDate = valid.map((loan) => loan.asOfDate).filter((date) => date !== null).sort().at(-1) ?? null;

  const row = { schema_version: 1, loans: valid, as_of_date: asOfDate };
  const mortgages = supabase.from("existing_mortgages");
  // Without a version the page believed nothing was saved: a plain insert, so
  // a mortgage saved meanwhile on another device is never overwritten.
  const write = expectedUpdatedAt === undefined
    ? mortgages.insert({ ...row, user_id: user.id })
    : mortgages.update(row).eq("user_id", user.id).eq("updated_at", expectedUpdatedAt);
  const { data, error } = await write
    .select("updated_at")
    .maybeSingle();
  if (!error && !data && expectedUpdatedAt !== undefined) return { ok: false, error: "changed" };
  if (error?.code === "23505") return { ok: false, error: "changed" };
  if (error || !data) {
    console.error("[my-mortgage] save failed:", { code: error?.code });
    return { ok: false, error: "failed" };
  }
  return { ok: true, updatedAt: data.updated_at };
}

export async function deleteMyMortgage(): Promise<{ ok: true } | { ok: false; error: MyMortgageError }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "unauthenticated" };
  const { error } = await supabase.from("existing_mortgages").delete().eq("user_id", user.id);
  if (error) {
    console.error("[my-mortgage] delete failed:", { code: error.code });
    return { ok: false, error: "failed" };
  }
  return { ok: true };
}
