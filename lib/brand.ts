import type { Locale } from "@/lib/i18n/config";

/**
 * The site's name, in one place. To rename the site, change these and the
 * `nav.appName` and `metadata` entries in the dictionaries; the
 * logo is components/BrandMark.tsx and the files in public/brand and app/.
 * Hebrew pages carry the Hebrew name: "mortgage" means little to most
 * Hebrew readers. File names (PDF, CSV) keep the Latin name.
 */
export const BRAND_NAME = "MortgageMentor";
export const BRAND_NAME_HE = "מנטור משכנתא";

export function brandName(locale: Locale): string {
  return locale === "he" ? BRAND_NAME_HE : BRAND_NAME;
}
