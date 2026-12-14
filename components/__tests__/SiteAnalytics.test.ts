import { describe, expect, it } from "vitest";
import { stripQuery } from "../SiteAnalytics";

describe("stripQuery", () => {
  it("drops calculator inputs from the recorded URL", () => {
    const event = stripQuery({ type: "pageview", url: "https://mashkanta-mentor.vercel.app/he/calculator?amount=900000&t=1#x" });
    expect(event).toEqual({ type: "pageview", url: "https://mashkanta-mentor.vercel.app/he/calculator" });
  });
});
