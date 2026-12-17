import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { defaultLocale, isValidLocale } from "@/lib/i18n/config";
import { sanitizeNextPath } from "@/lib/auth/redirect-target";
import { createClient } from "@/lib/supabase/server";

/**
 * Exchanges an auth confirmation for a session, then redirects to the
 * sanitized `next` path. Placed inside the [locale] segment on purpose —
 * anywhere outside it gets caught by proxy.ts's own locale redirect before
 * this handler would ever run.
 *
 * Handles both shapes Supabase can send here:
 *  - `code` — the PKCE authorization-code shape; this is what Google OAuth
 *    (the active sign-in method) produces, verified with
 *    exchangeCodeForSession.
 *  - `token_hash` + `type` — the email-OTP/magic-link confirmation shape;
 *    verified with verifyOtp. Not currently reachable (no email-based sign-in
 *    is wired up), kept so this route doesn't need to change if one is added.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale: rawLocale } = await params;
  const locale = isValidLocale(rawLocale) ? rawLocale : defaultLocale;

  const { searchParams } = request.nextUrl;
  const next = sanitizeNextPath(searchParams.get("next"), `/${locale}/saved`);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  // Set when Google or Supabase reports a failure instead of sending a code
  // (also forwarded here by AuthErrorRedirect when Supabase falls back to
  // the Site URL), so the reason reaches the server logs.
  const providerError = searchParams.get("error");

  const supabase = await createClient();

  // Error details come from Supabase or from the query string, which anyone
  // can write, so keep them to one short printable line in the logs.
  const clean = (value: string | null | undefined) =>
    (value ?? "").replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, " ").trim().slice(0, 200);

  let verified = false;
  let failure: string | null = null;
  if (tokenHash && type && ["signup", "invite", "magiclink", "recovery", "email_change", "email"].includes(type)) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    verified = !error;
    if (error) failure = `verifyOtp: ${clean(error.code)} ${clean(error.message)}`;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verified = !error;
    if (error) failure = `exchangeCodeForSession: ${clean(error.code)} ${clean(error.message)}`;
  } else if (providerError) {
    failure = `provider: ${clean(providerError)} ${clean(searchParams.get("error_code"))} ${clean(searchParams.get("error_description"))}`;
  } else {
    failure = "no code or token in callback";
  }

  if (!verified) {
    // Never log the code or token itself, only the reason.
    console.error(`[auth/callback] sign-in failed: ${(failure ?? "unknown").slice(0, 300)}`);
  }

  const redirectUrl = new URL(
    verified ? next : `/${locale}/signin`,
    request.url,
  );
  if (!verified) {
    redirectUrl.searchParams.set("error", "auth");
    redirectUrl.searchParams.set("next", next);
  }
  return NextResponse.redirect(redirectUrl, { headers: { "Cache-Control": "private, no-store" } });
}
