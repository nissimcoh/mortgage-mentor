import { brandName } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import ReportGuide from "@/components/ReportGuide";
import { legalLabels } from "@/lib/legal/labels";
import { notFound } from "next/navigation";
import MyMortgage from "@/components/MyMortgage";
import { isValidLocale } from "@/lib/i18n/config";
import { getCalculatorRateSnapshot } from "@/lib/market-data/get-market-snapshot";
import { getMortgageForecastData } from "@/lib/market-data/sources/boi-mortgage-forecast";
import type { ExistingMortgageMarket } from "@/lib/payoff-report";
import { loadMyMortgage } from "@/lib/payoff-report/load-saved";
import { COMPARISON_COLUMNS, loadComparisonScenarios } from "@/lib/scenarios/load-comparison";
import { createClient } from "@/lib/supabase/server";
import { getDictionary } from "../dictionaries";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  const dict = await getDictionary(locale);
  return {
    title: `${dict.payoffPage.title} | ${brandName(locale)}`,
    description: dict.payoffPage.intro,
    robots: { index: false, follow: false },
  };
}

export default async function MyMortgagePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();

  // Visitors can see instructions. Account data and paid reads require sign-in.
  const [supabase, dict] = await Promise.all([createClient(), getDictionary(locale)]);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const labels = dict.payoffPage;
  const heading = (
    <>
        <Link
          href={`/${locale}`}
          className="inline-flex items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900"
        >
          {dict.calculator.backToHome}
        </Link>
        <h1 className="mt-4 mb-3 text-3xl font-semibold tracking-tight sm:text-5xl">
          {dict.payoffPage.title}
        </h1>
        <p className="mb-6 max-w-3xl text-base leading-7 text-slate-600 sm:text-lg">{dict.payoffPage.intro}</p>
    </>
  );
  if (!user) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 pt-8 pb-16 text-slate-900 sm:px-6 sm:pt-14">
        {heading}
        <section className="glass-panel p-5 sm:p-7">
          <h2 className="mb-5 text-xl font-semibold">{labels.reportHelpTitle}</h2>
          <ReportGuide labels={labels} />
          <div className="mt-6 border-t border-slate-200 pt-5">
            <p className="text-sm leading-6 text-slate-600">
              {labels.privacyNote}{" "}
              <Link className="underline" href={`/${locale}/privacy`}>{legalLabels[locale].privacy}</Link>
            </p>
            <Link href={`/${locale}/signin?next=${encodeURIComponent(`/${locale}/my-mortgage`)}`}
              className="glass-button mt-5 inline-flex min-h-12 w-full items-center justify-center px-6 font-medium sm:w-auto">
              {labels.signInToUpload}
            </Link>
          </div>
        </section>
      </main>
    );
  }

  // The same official sources as the calculator; both degrade to dated
  // fallbacks and never throw. Only the latest curve reaches the client.
  // Saved mixes for the refinance comparison: same session and RLS boundary
  // as /compare, without payment series (fetched when a mix is selected).
  const mixesQuery = supabase
    .from("mortgage_scenarios")
    .select(COMPARISON_COLUMNS)
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });
  const [rateSnapshot, forecastData, loaded, mixRows] = await Promise.all([
    getCalculatorRateSnapshot(),
    getMortgageForecastData(),
    loadMyMortgage(user.id),
    mixesQuery,
  ]);
  const mixes = mixRows.error ? [] : await loadComparisonScenarios(mixRows.data ?? [], []);
  const curve = forecastData.curves[0];
  const market: ExistingMortgageMarket = {
    boiRatePercent: rateSnapshot.boiRate.ratePercent,
    nominalZeroYieldsPercent: curve.nominalZeroYieldsPercent,
    realZeroYieldsPercent: curve.realZeroYieldsPercent,
    expectedCpiIndex: curve.expectedCpiIndex,
    curveId: curve.id,
  };

  return (
    <main className="bg-transparent text-slate-900">
      <section className="mx-auto max-w-4xl px-4 pt-8 pb-16 sm:px-6 sm:pt-14">
        {heading}
        {loaded.status === "failed" ? (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {labels.loadError}
          </p>
        ) : <MyMortgage
          locale={locale}
          labels={dict.payoffPage}
          calculatorLabels={dict.calculator}
          market={market}
          initialSaved={loaded.status === "saved" ? loaded.saved : null}
          replacesUpdatedAt={loaded.status === "unreadable" ? loaded.updatedAt : undefined}
          readingAvailable={Boolean(process.env.ANTHROPIC_API_KEY)}
          mixes={mixes}
          comparisonLabels={dict.savedComparison}
          share={{ labels: dict.shareImage, siteName: dict.nav.appName }}
        />}
      </section>
    </main>
  );
}
