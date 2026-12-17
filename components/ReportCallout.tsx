import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import Icon from "./Icon";

export default function ReportCallout({ locale }: { locale: Locale }) {
  const he = locale === "he";
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-accent-soft p-5 sm:flex-row sm:items-center sm:px-7">
      <Icon name="layers" size={30} className="hidden shrink-0 text-accent sm:block" />
      <div className="flex-1">
        <h2 className="text-lg font-semibold">{he ? "יש לכם כבר משכנתא?" : "Already have a mortgage?"}</h2>
        <p className="mt-1 leading-6 text-slate-700">
          {he ? "העלו את דוח היתרות מהבנק והשוו לתמהיל אחר" : "Upload your bank’s balance report and compare your mortgage with another mix."}
        </p>
      </div>
      <Link href={`/${locale}/my-mortgage`} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 font-semibold text-accent-strong hover:underline">
        {he ? "להעלאת דוח יתרות" : "Upload a balance report"}
        <Icon name="chevron" size={16} className="rtl:-scale-x-100" />
      </Link>
    </section>
  );
}
