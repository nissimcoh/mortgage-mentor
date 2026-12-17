import { describe, expect, it } from "vitest";
import { stripQuery } from "../SiteAnalytics";

describe("stripQuery", () => {
  it("drops calculator inputs from the recorded URL", () => {
    const event = stripQuery({ type: "pageview", url: "https://mashkanta-mentor.vercel.app/he/calculator?amount=900000&t=1#x" });
    expect(event).toEqual({ type: "pageview", url: "https://mashkanta-mentor.vercel.app/he/calculator" });
  });
});

it("groups saved detail views without sending the scenario ID", () => {
  const event = stripQuery({ type: "pageview", url: "https://example.com/en/saved/private-id?amount=500000#details" });
  expect(event.url).toBe("https://example.com/en/saved/scenario");
});
