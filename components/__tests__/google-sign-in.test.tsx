// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import he from "@/app/[locale]/dictionaries/he.json";
import GoogleSignInButton from "../GoogleSignInButton";
import { click, mount, unmount } from "./dom-helpers";

vi.mock("@/lib/supabase/lazy-client", () => ({
  loadSupabaseClient: async () => ({ auth: { signInWithOAuth: async () => ({ error: null }) } }),
}));

afterEach(unmount);

it("works again after pressing Back from Google", async () => {
  await mount(<GoogleSignInButton locale="he" next="/he/saved" labels={he.signinPage} />);
  const signIn = document.querySelector("button")!;
  await click(signIn);
  expect(signIn.disabled).toBe(true);
  await act(async () => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
  expect(signIn.disabled).toBe(false);
});
