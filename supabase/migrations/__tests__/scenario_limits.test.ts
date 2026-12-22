import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const read = (...path: string[]) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), ...path), "utf8");
const sql = read("..", "20261222100000_scenario_limits.sql");

it("limits the size and number of saved scenarios without failing on existing rows", () => {
  expect(sql).toMatch(/octet_length\(input_payload::text\) <= 32768/);
  expect(sql).toMatch(/\) not valid;/);
  expect(sql).toMatch(/before insert on public\.mortgage_scenarios/);
  expect(sql).toMatch(/set search_path = ''/);
  expect(sql).toMatch(/revoke all on function public\.enforce_scenario_limit\(\) from public, anon, authenticated/);
});

it("raises the message the save action recognizes", () => {
  expect(sql).toContain("raise exception 'SCENARIO_LIMIT' using errcode = 'P0001'");
  expect(read("..", "..", "..", "lib", "scenarios", "actions.ts")).toContain('error.message === "SCENARIO_LIMIT"');
});
