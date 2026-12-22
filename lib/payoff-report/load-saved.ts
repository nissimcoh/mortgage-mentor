import "server-only";

import { createClient } from "../supabase/server";
import { readSavedLoans, type SavedMyMortgage } from "./saved";

export type LoadedMyMortgage =
  | { status: "none" }
  | { status: "saved"; saved: SavedMyMortgage }
  /** A row exists but no longer validates; it can be replaced, not shown. */
  | { status: "unreadable"; updatedAt: string }
  /** Unknown whether one exists: never present this as "nothing saved". */
  | { status: "failed" };

/**
 * For server components only (deliberately not a server action, so it can't
 * be called from the browser with someone else's id): the signed-in user's
 * saved mortgage. RLS limits the read to the caller's own row.
 */
export async function loadMyMortgage(userId: string): Promise<LoadedMyMortgage> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("existing_mortgages")
    .select("loans, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[my-mortgage] load failed:", { code: error.code });
    return { status: "failed" };
  }
  if (!data) return { status: "none" };
  const loans = readSavedLoans(data.loans);
  return loans
    ? { status: "saved", saved: { loans, updatedAt: data.updated_at } }
    : { status: "unreadable", updatedAt: data.updated_at };
}
