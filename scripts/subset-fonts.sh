#!/usr/bin/env bash
# Regenerates the web fonts in public/fonts/ from the full fonts in
# src/assets/fonts/ (the same files the share images are drawn with). Run it
# from anywhere: `bash scripts/subset-fonts.sh`.
#
# Each font is cut in two, and globals.css declares the halves as one family
# with a `unicode-range` each:
#
# - `-latin`: Basic Latin, Latin-1 and common typographic punctuation. Every
#   word the site writes, every agent's name included, is in it, so it is the
#   file every page preloads.
# - `-ext`: everything else the font has (more Latin, Greek, Cyrillic, more
#   symbols). A browser only fetches it for a page that shows one of those
#   characters, such as a player name typed in Cyrillic, which then keeps the
#   font instead of falling back to Arial.
#
# If you change LATIN below, change the `unicode-range` of the `-latin` faces
# in src/app/globals.css to match, and set the `-ext` faces' ranges to what
# this script prints for them.
# It ends by checking that the two halves together keep every character the
# source maps, and that globals.css declares the ranges they were cut to, and
# fails if not.
#
# Needs fonttools with brotli. By default it runs a pinned fonttools through
# uvx; point FONTTOOLS at another `fonttools` command, and PYTHON at a Python
# that can import it, to use something else (for example
# `FONTTOOLS="python3 -m fontTools" PYTHON=python3`).
# Timestamps are kept from the source, so the same inputs and fonttools version
# give byte-identical files.
set -euo pipefail
# FONTTOOLS is expanded unquoted so it can hold a command with arguments; keep
# the brackets in "fonttools[woff]" from being read as a glob.
set -f

FONTTOOLS="${FONTTOOLS:-uvx --from fonttools[woff]==4.62.1 fonttools}"
# The Python that works out the -ext ranges, which needs fonttools too.
PYTHON="${PYTHON:-uvx --from fonttools==4.62.1 python}"

# Everything in Basic Latin and Latin-1, plus: ı Œ œ ʼ ˆ ˚ ˜ – — ‘ ’ ‚ “ ” „
# • … ‹ › € ™ −
LATIN="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02BC,U+02C6,U+02DA,\
U+02DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+20AC,\
U+2122,U+2212"

# OpenType features kept on top of fonttools' default set (the ones browsers
# apply on their own: kerning, standard ligatures, marks and so on). tnum is
# for `font-variant-numeric: tabular-nums`; case is cheap and keeps Tungsten's
# capital punctuation. The rest (small caps, stylistic sets, old-style
# figures) the site never asks for, and DIN's are most of its weight.
FEATURES="tnum,case"

# source in src/assets/fonts, name in public/fonts
FONTS=(
  "DINNextW1G-Regular.ttf DINNextW1G-Regular"
  "Tungsten-Bold.ttf Tungsten-Bold"
)

root="$(cd "$(dirname "$0")/.." && pwd)"
src_dir="$root/src/assets/fonts"
out_dir="$root/public/fonts"

# Prints, as a unicode-range, the characters a font maps other than the ones
# in LATIN and controls. Private-use characters stay: DIN maps its fi and fl
# ligatures there too, and text pasted from old sources can carry them.
ext_range() {
  $PYTHON -I - "$1" "$LATIN" <<'PY'
import sys
from fontTools.ttLib import TTFont

def parse(spec):
    out = set()
    for part in spec.split(","):
        lo, _, hi = part.strip()[2:].partition("-")
        out.update(range(int(lo, 16), int(hi or lo, 16) + 1))
    return out

latin = parse(sys.argv[2])
cps = sorted(
    cp
    for cp in TTFont(sys.argv[1]).getBestCmap()
    if cp >= 0x20 and cp not in latin
)
ranges, start = [], None
for i, cp in enumerate(cps):
    if start is None:
        start = cp
    if i + 1 == len(cps) or cps[i + 1] != cp + 1:
        ranges.append(f"U+{start:04X}" if start == cp else f"U+{start:04X}-{cp:04X}")
        start = None
print(",".join(ranges))
PY
}

for entry in "${FONTS[@]}"; do
  read -r source name <<<"$entry"
  src="$src_dir/$source"
  ext="$(ext_range "$src")"
  for part in latin ext; do
    if [ "$part" = latin ]; then unicodes="$LATIN"; else unicodes="$ext"; fi
    dest="$out_dir/$name-$part.woff2"
    $FONTTOOLS subset "$src" \
      --unicodes="$unicodes" \
      --layout-features+="$FEATURES" \
      --desubroutinize \
      --flavor=woff2 \
      --output-file="$dest"
    echo "$dest: $(wc -c <"$dest") bytes"
  done
  echo "  $name-ext unicode-range: $ext"
done

# Checks that the two halves of each font together still map every character
# the source does (but controls), and that globals.css declares the ranges
# the halves were cut to, so a regeneration cannot drop glyphs unnoticed.
$PYTHON -I - "$src_dir" "$out_dir" "$root/src/app/globals.css" "$LATIN" \
  "${FONTS[@]}" <<'PY'
import re
import sys
from fontTools.ttLib import TTFont

src_dir, out_dir, css_path, latin, *fonts = sys.argv[1:]
css = open(css_path, encoding="utf-8").read()


def codepoints(spec):
    out = set()
    for part in spec.split(","):
        part = part.strip().upper()
        if not part:
            continue
        lo, _, hi = part[2:].partition("-")
        out.update(range(int(lo, 16), int(hi or lo, 16) + 1))
    return out


failed = False
for entry in fonts:
    source, name = entry.split()
    want = {cp for cp in TTFont(f"{src_dir}/{source}").getBestCmap() if cp >= 0x20}
    halves = {}
    for part in ("latin", "ext"):
        halves[part] = set(TTFont(f"{out_dir}/{name}-{part}.woff2").getBestCmap())
        face = re.search(
            rf'url\("/fonts/{re.escape(name)}-{part}\.woff2"\)[^}}]*'
            r"unicode-range:([^;]*);",
            css,
        )
        expected = codepoints(latin) if part == "latin" else want - codepoints(latin)
        if not face:
            print(f"{name}-{part}: no @font-face with a unicode-range in globals.css")
            failed = True
        elif codepoints(face.group(1)) != expected:
            print(f"{name}-{part}: unicode-range in globals.css is out of date")
            failed = True
    missing = want - halves["latin"] - halves["ext"]
    if missing:
        print(f"{name}: lost " + ", ".join(f"U+{cp:04X}" for cp in sorted(missing)))
        failed = True
sys.exit(1 if failed else 0)
PY
echo "Coverage and globals.css ranges check out."
