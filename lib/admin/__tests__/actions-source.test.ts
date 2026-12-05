import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Static source-text assertions (same convention as
 * lib/scenarios/__tests__/actions-source.test.ts) for the admin guard and
 * its error contract: admin access is re-checked on every call, there is
 * no service-role key, and only the allowed error codes exist.
 */
const here = dirname(fileURLToPath(import.meta.url));
const guardSource = readFileSync(join(here, "..", "guard.ts"), "utf8");
const contractSource = readFileSync(join(here, "..", "contract.ts"), "utf8");

describe("lib/admin/guard.ts — requireAdmin", () => {
  it("checks auth.getUser() before the is_current_user_admin RPC", () => {
    const authIndex = guardSource.indexOf("auth.getUser()");
    const rpcIndex = guardSource.indexOf('rpc(\n    "is_current_user_admin"');
    expect(authIndex).toBeGreaterThan(-1);
    expect(rpcIndex).toBeGreaterThan(-1);
    expect(authIndex).toBeLessThan(rpcIndex);
  });

  it("returns unauthenticated for a signed-out caller, before ever calling the admin RPC", () => {
    const returnIndex = guardSource.indexOf(
      'if (!user) return { ok: false, error: "unauthenticated" };',
    );
    const rpcIndex = guardSource.indexOf('rpc(\n    "is_current_user_admin"');
    expect(returnIndex).toBeGreaterThan(-1);
    expect(returnIndex).toBeLessThan(rpcIndex);
  });

  it("treats both an RPC error and a false result as forbidden — never assumes admin by default", () => {
    expect(guardSource).toMatch(/if \(error\) \{[\s\S]*?error: "forbidden"/);
    expect(guardSource).toMatch(
      /if \(isAdmin !== true\) return \{ ok: false, error: "forbidden" \};/,
    );
  });

  it("determines admin status via the database's own is_current_user_admin(), never a hardcoded email check in the app", () => {
    expect(guardSource).toMatch(/is_current_user_admin/);
    expect(guardSource).not.toMatch(/@gmail\.com/);
    expect(guardSource).not.toMatch(/ADMIN_EMAILS/);
  });

  it("never references a service-role or secret key", () => {
    expect(guardSource).not.toMatch(/service_role/i);
    expect(guardSource).not.toMatch(/SECRET_KEY/);
  });
});

describe("lib/admin/contract.ts — safe, closed error set", () => {
  it("only defines the expected admin error codes", () => {
    const matches = [...contractSource.matchAll(/"([a-z-]+)"/g)].map(
      (m) => m[1],
    );
    const allowed = [
      "unauthenticated",
      "forbidden",
    ];
    expect(matches.length).toBeGreaterThan(0);
    for (const code of matches) {
      expect(allowed, `unexpected admin error code "${code}"`).toContain(
        code,
      );
    }
  });
});
