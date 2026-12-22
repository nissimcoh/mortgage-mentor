// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import NavigationProgress from "../NavigationProgress";
import { click, mount, unmount } from "./dom-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/he/learn", useSearchParams: () => new URLSearchParams() }));

afterEach(unmount);

it("shows for a link that handles its own navigation, as next/link does", async () => {
  // A plain anchor on purpose: it stands in for the one next/link renders.
  // eslint-disable-next-line @next/next/no-html-link-for-pages
  await mount(<><NavigationProgress /><a href="/he/calculator" onClick={(event) => event.preventDefault()}>go</a></>);
  expect(document.querySelector(".nav-progress")).toBeNull();
  await click(document.querySelector("a")!);
  expect(document.querySelector('.nav-progress[data-phase="loading"]')).not.toBeNull();
});
