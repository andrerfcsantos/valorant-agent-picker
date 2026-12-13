import { describe, expect, test } from "vite-plus/test";

import { drawAhead, pickFrom, rollBasis, takeRoll } from "./roll";

const pool = [{ key: "jett" }, { key: "sage" }, { key: "omen" }];

/** A random source that replays `values`, for deterministic draws. */
function replay(...values: number[]): () => number {
  let i = 0;
  return () => values[i++];
}

describe("pickFrom", () => {
  test("picks by the random value", () => {
    expect(pickFrom(pool, null, false, () => 0)?.key).toBe("jett");
    expect(pickFrom(pool, null, false, () => 0.99)?.key).toBe("omen");
  });

  test("never repeats the previous agent when asked not to", () => {
    for (const r of [0, 0.4, 0.99]) {
      expect(pickFrom(pool, "jett", true, () => r)?.key).not.toBe("jett");
    }
  });

  test("may repeat when that is allowed, or when nobody else is left", () => {
    expect(pickFrom(pool, "jett", false, () => 0)?.key).toBe("jett");
    expect(pickFrom([{ key: "jett" }], "jett", true, () => 0)?.key).toBe(
      "jett",
    );
  });

  test("an empty pool has nobody to give", () => {
    expect(pickFrom([], null, false)).toBeNull();
  });
});

describe("rollBasis", () => {
  test("changes with the pool", () => {
    expect(rollBasis(pool, "jett", false)).not.toBe(
      rollBasis(pool.slice(1), "jett", false),
    );
  });

  test("depends on the previous agent only while it cannot repeat", () => {
    expect(rollBasis(pool, "jett", false)).toBe(rollBasis(pool, "sage", false));
    expect(rollBasis(pool, "jett", true)).not.toBe(
      rollBasis(pool, "sage", true),
    );
    expect(rollBasis(pool, "jett", true)).not.toBe(
      rollBasis(pool, "jett", false),
    );
  });
});

describe("takeRoll", () => {
  test("uses the draw made ahead while nothing it depended on changed", () => {
    const ahead = drawAhead(pool, "jett", true, () => 0.99);
    expect(ahead?.agent.key).toBe("omen");
    // A fresh draw would give sage; the one drawn ahead wins.
    expect(takeRoll(ahead, pool, "jett", true, () => 0)?.key).toBe("omen");
  });

  test("draws again when the pool changed since", () => {
    const ahead = drawAhead(pool, "jett", false, () => 0.99);
    const narrower = pool.slice(0, 2);
    expect(takeRoll(ahead, narrower, "jett", false, () => 0.99)?.key).toBe(
      "sage",
    );
  });

  test("draws again when the rule or the previous agent changed since", () => {
    const ahead = drawAhead(pool, "sage", true, replay(0));
    expect(ahead?.agent.key).toBe("jett");
    // Now jett is on screen and may not repeat: the draw no longer applies.
    expect(takeRoll(ahead, pool, "jett", true, () => 0)?.key).toBe("sage");
    expect(takeRoll(ahead, pool, "sage", false, () => 0.99)?.key).toBe("omen");
  });

  test("draws when nothing was drawn ahead", () => {
    expect(takeRoll(null, pool, null, false, () => 0.5)?.key).toBe("sage");
  });
});
