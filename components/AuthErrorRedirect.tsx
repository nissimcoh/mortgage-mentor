"use client";

import { useEffect } from "react";
import type { Locale } from "@/lib/i18n/config";

/**
 * When Google or Supabase can't finish a sign-in, Supabase may send the
 * browser to the Site URL (the home page) with the reason in the query or
 * the hash (`error`, `error_code`, `error_description`) instead of to our
 * callback. Without this the visitor just sees the home page with no
 * explanation. Forward those reports to the auth callback, which logs the
 * reason and lands on the sign-in page with the Hebrew "try again" message.
 *
 * Our own `/signin?error=auth` carries no `error_description` or
 * `error_code`, so it is never caught here.
 */
export default function AuthErrorRedirect({ locale }: { locale: Locale }) {
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const source = [query, hash].find(
      (params) =>
        params.has("error") &&
        (params.has("error_description") || params.has("error_code")),
    );
    if (!source) return;

    // Only the three reason fields, shortened; the callback cleans them again
    // before logging and never shows them to the visitor.
    const forward = new URLSearchParams({ error: "provider" });
    for (const key of ["error", "error_code", "error_description"]) {
      const value = source.get(key);
      if (value) forward.set(key, value.slice(0, 200));
    }
    window.location.replace(`/${locale}/auth/callback?${forward.toString()}`);
  }, [locale]);

  return null;
}
