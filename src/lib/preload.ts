import { preload } from "react-dom";
import { ICON_SPRITE, ROLE_SPRITE } from "@/data/spriteMap";

/**
 * Resource hints, issued with React's `preload()` from whatever renders the
 * resource. React emits each URL once per page, in `<head>`, and only on the
 * pages that call it; `<link rel="preload">` written into the layout's JSX
 * came out twice on every page, including those that never use the file.
 */

/**
 * Every page sets text in these, and CSS alone finds them late. Only the
 * Latin halves: the rest of each font is fetched when a page needs it (see
 * the `@font-face` rules in globals.css).
 */
const FONTS = [
  "/fonts/Tungsten-Bold-latin.woff2",
  "/fonts/valorant-regular-webfont.woff2",
  "/fonts/DINNextW1G-Regular-latin.woff2",
];

export function preloadFonts(): void {
  for (const href of FONTS) {
    preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }
}

/**
 * The agent icon and role icon sheets. They are CSS backgrounds set from
 * script, so without a hint the browser only asks for them once React has
 * rendered the roster. For the pages that show agents; not the about page.
 */
export function preloadSpriteSheets(): void {
  preload(ICON_SPRITE.src, { as: "image", type: "image/webp" });
  preload(ROLE_SPRITE.src, { as: "image", type: "image/webp" });
}
