"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

// Calculator inputs are encoded in URL query strings. Count visits by page
// only: drop the query and hash before Vercel Web Analytics records the view.
export function stripQuery(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  url.pathname = url.pathname.replace(/^(\/(?:he|en)\/saved)\/.+$/, "$1/scenario");
  url.search = "";
  url.hash = "";
  return { ...event, url: url.toString() };
}

export default function SiteAnalytics() {
  return <Analytics beforeSend={stripQuery} />;
}
