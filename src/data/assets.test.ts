import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";

import { ICON_SPRITE, ROLE_SPRITE } from "./spriteMap";

const PUBLIC_DIR = join(import.meta.dirname, "..", "..", "public");

/** The rules in public/_headers: each path pattern with its header lines. */
function headerRules(): { pattern: string; headers: string[] }[] {
  const rules: { pattern: string; headers: string[] }[] = [];
  for (const line of readFileSync(join(PUBLIC_DIR, "_headers"), "utf8").split(
    "\n",
  )) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (/^\s/.test(line)) rules.at(-1)?.headers.push(line.trim());
    else rules.push({ pattern: line.trim(), headers: [] });
  }
  return rules;
}

/** Cloudflare's matching: `*` is a splat that matches anything. */
function matches(pattern: string, path: string): boolean {
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}$`).test(path);
}

function cacheControlFor(path: string): string[] {
  return headerRules()
    .filter((rule) => matches(rule.pattern, path))
    .flatMap((rule) =>
      rule.headers.filter((header) => header.startsWith("Cache-Control:")),
    );
}

describe("sprite sheets", () => {
  test.each([ICON_SPRITE.src, ROLE_SPRITE.src])(
    "%s is a hashed file that exists",
    (src) => {
      expect(src).toMatch(/^\/sprites\/[a-z-]+\.[0-9a-f]{10}\.webp$/);
      expect(existsSync(join(PUBLIC_DIR, src))).toBe(true);
    },
  );
});

describe("public/_headers cache rules", () => {
  // Cloudflare joins the values of every rule that matches, so a path under
  // two Cache-Control rules would get one garbled header.
  test.each([
    [ICON_SPRITE.src, "immutable"],
    [ROLE_SPRITE.src, "immutable"],
    ["/_next/static/chunks/main.js", "immutable"],
    ["/fonts/Tungsten-Bold.woff2", "stale-while-revalidate"],
    ["/imgs/agents/portraits/jett.webp", "stale-while-revalidate"],
    ["/imgs/logo/ap-logo.webp", "stale-while-revalidate"],
  ])("%s gets exactly one policy (%s)", (path, expected) => {
    const policies = cacheControlFor(path);
    expect(policies).toHaveLength(1);
    expect(policies[0]).toContain(expected);
  });

  test("pages are left to the default policy", () => {
    expect(cacheControlFor("/")).toEqual([]);
    expect(cacheControlFor("/squad")).toEqual([]);
  });
});
