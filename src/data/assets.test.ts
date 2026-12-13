import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { describe, expect, test } from "vite-plus/test";

import { portraitSrc } from "@/lib/portraits";
import { getAllAgents } from "./agents";
import { ICON_SPRITE, ROLE_SPRITE } from "./spriteMap";

const PUBLIC_DIR = join(import.meta.dirname, "..", "..", "public");
const APP_DIR = join(import.meta.dirname, "..", "app");

/** Every page the app exports, as the path Workers serves it at. */
const PAGE_ROUTES = readdirSync(APP_DIR, { recursive: true, encoding: "utf8" })
  .filter((file) => file === "page.tsx" || file.endsWith(`${sep}page.tsx`))
  .map((file) =>
    `/${dirname(file).split(sep).join("/")}`.replace(/\/\.$/, "/"),
  );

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

  // They are served as immutable: a sheet changed in place would never reach
  // returning visitors, so the name has to follow the contents.
  test.each([ICON_SPRITE.src, ROLE_SPRITE.src])(
    "%s is named after its contents",
    (src) => {
      const hash = createHash("sha256")
        .update(readFileSync(join(PUBLIC_DIR, src)))
        .digest("hex")
        .slice(0, 10);
      expect(src).toContain(`.${hash}.webp`);
    },
  );
});

describe("portraits", () => {
  test.each(getAllAgents().map((agent) => agent.key))(
    "%s has its own portrait file",
    (key) => {
      expect(existsSync(join(PUBLIC_DIR, portraitSrc(key)))).toBe(true);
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
    ["/fonts/Tungsten-Bold-latin.woff2", "stale-while-revalidate"],
    ["/imgs/agents/portraits/jett.webp", "stale-while-revalidate"],
    ["/imgs/logo/ap-logo.webp", "stale-while-revalidate"],
    ["/favicon.ico", "max-age=86400"],
    ["/icon.png", "max-age=86400"],
    ["/apple-icon.png", "max-age=86400"],
    ["/manifest.webmanifest", "max-age=86400"],
    ["/opengraph-image", "max-age=86400"],
    ["/share/agent/opengraph-image", "max-age=86400"],
    ["/share/squad/opengraph-image", "max-age=86400"],
    ["/robots.txt", "max-age=3600"],
    ["/sitemap.xml", "max-age=3600"],
  ])("%s gets exactly one policy (%s)", (path, expected) => {
    const policies = cacheControlFor(path);
    expect(policies).toHaveLength(1);
    expect(policies[0]).toContain(expected);
  });

  // A page names its build's chunks, which a deploy removes, so it must never
  // be used from cache without revalidating.
  test.each(PAGE_ROUTES)("page %s is always revalidated", (route) => {
    expect(cacheControlFor(route)).toEqual([
      "Cache-Control: public,max-age=0,must-revalidate",
    ]);
  });

  test("a path with no page keeps the platform default", () => {
    expect(cacheControlFor("/no-such-page")).toEqual([]);
  });
});
