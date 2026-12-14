import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
// Type-only import: erased at compile time, keeps the server-only
// dictionary module out of the client bundle.
import type { Dictionary } from "@/app/[locale]/dictionaries";
import AppHeader from "./AppHeader";
import AuthErrorRedirect from "./AuthErrorRedirect";
import BottomNav from "./BottomNav";
import SiteFooter from "./SiteFooter";

interface AppShellProps {
  locale: Locale;
  nav: Dictionary["nav"];
  accountMenu: Dictionary["accountMenu"];
  children: ReactNode;
}

/**
 * Every locale page renders through this shell: a sticky top header
 * (desktop nav + language switcher + sign-in/account menu) and, on mobile
 * only, a floating bottom tab bar. The content wrapper's bottom padding (5rem
 * plus the iOS home-indicator inset, which the bar is also lifted by)
 * keeps the bar from ever covering the last bit of page content on mobile;
 * it's removed on desktop where the bottom bar doesn't render at all.
 */
export default function AppShell({
  locale,
  nav,
  accountMenu,
  children,
}: AppShellProps) {
  return (
    <>
      <AuthErrorRedirect locale={locale} />
      <AppHeader locale={locale} labels={nav} accountMenu={accountMenu} />
      <div className="flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">{children}<SiteFooter locale={locale} nav={nav} /></div>
      <BottomNav locale={locale} labels={nav} />
    </>
  );
}
