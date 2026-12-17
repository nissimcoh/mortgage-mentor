/**
 * Validates a user-supplied post-auth "next" redirect target. Pure
 * TypeScript, no framework imports — used by both the sign-in page (to
 * embed `next` into the magic-link's emailRedirectTo) and the auth
 * callback route (to redirect there after a successful verification).
 */

import { locales } from "../i18n/config";

const LOCALE_PATH_PATTERN = new RegExp(`^/(${locales.join("|")})(/.*)?$`);

/**
 * Only a same-origin, locale-prefixed, in-app path is ever accepted.
 * Rejects protocol-relative paths ("//host/..."), absolute URLs
 * ("https://...", "javascript:..."), and anything missing a recognized
 * locale prefix — falls back to `fallback` for everything else, so a
 * malicious "next" value can never send someone off-site after signing in.
 */
export function sanitizeNextPath(
  raw: unknown,
  fallback: string,
): string {
  if (typeof raw !== "string" || !raw || /[\\\p{Cc}]/u.test(raw)) return fallback;
  // Reject ambiguous paths before URL normalization. Leave legitimate
  // calculator query values (including encoded punctuation) alone.
  const path = raw.split(/[?#]/, 1)[0];
  if (/%(?:2f|5c|2e|25|0[0-9a-f]|1[0-9a-f]|7f)/i.test(path) ||
      path.split("/").some(segment => segment === "." || segment === "..") ||
      /^\/(?:he|en)\/(?:signin|auth\/callback)\/?$/.test(path)) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (!LOCALE_PATH_PATTERN.test(raw)) return fallback;
  return raw;
}
