import { describe, expect, test } from "vite-plus/test";
import { getAllAgents } from "@/data/agents";
import { poolFor } from "./pool";

describe("poolFor", () => {
  const all = getAllAgents();

  test("is the selected agents, in roster order", () => {
    const pool = poolFor(new Set(["sage", "jett"]));
    expect(pool.map((agent) => agent.key)).toEqual(
      all.filter((a) => a.key === "sage" || a.key === "jett").map((a) => a.key),
    );
  });

  test("is every agent when nothing is selected", () => {
    expect(poolFor(new Set())).toEqual(all);
  });

  test("is every agent when the selection names no agent on the roster", () => {
    expect(poolFor(new Set(["retired"]))).toEqual(all);
  });

  test("ignores unknown keys next to known ones", () => {
    expect(poolFor(new Set(["retired", "sage"])).map((a) => a.key)).toEqual([
      "sage",
    ]);
  });
});
