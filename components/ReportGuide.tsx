import type { Dictionary } from "@/app/[locale]/dictionaries";

export default function ReportGuide({ labels }: { labels: Dictionary["payoffPage"] }) {
  return (
    <ol className="grid gap-5 text-start sm:grid-cols-3 sm:gap-6">
      {[labels.reportHelpBody, labels.guideBank, labels.guideReview].map((body, index) => (
        <li key={index}>
          <h3 className="flex items-center gap-2 font-semibold">
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-sm text-accent-strong">
              {index + 1}
            </span>
            {labels.guideSteps[index]}
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
        </li>
      ))}
    </ol>
  );
}
