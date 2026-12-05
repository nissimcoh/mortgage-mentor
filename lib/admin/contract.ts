/**
 * Failure contract of the admin guard (requireAdmin/requireOwner). A small,
 * stable, closed set of codes — never a raw database/Postgres error message —
 * mirroring the same convention as lib/scenarios/contract.ts.
 */

export type AdminActionError = "unauthenticated" | "forbidden";

export interface AdminActionFailure {
  ok: false;
  error: AdminActionError;
}
