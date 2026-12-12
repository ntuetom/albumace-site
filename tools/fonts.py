#!/usr/bin/env python3
"""Builds the site's web fonts, cut down to the characters its pages use.

Run it after changing any text, then commit the fonts it writes to fonts/:

    python3 tools/fonts.py [--source-dir DIR]

To only check that the fonts cover the text, without downloading or writing anything:

    python3 tools/fonts.py --check

A character missing from the fonts shows in the visitor's system font, which stands out mid-word.

It needs `pip install fonttools==4.60.2 brotli==1.2.1` in a virtual environment. The full fonts are
about 26 MB, so they aren't in the repo: they are downloaded from google/fonts at a fixed commit,
checked against the hashes below, and kept in DIR. The default is the folder AlbumAce's own
Tools/FontSubset uses, so the app and the site share one download.

The fonts are LXGW WenKai TC for text and Space Mono for numbers, the same as in the app. Both are
under the SIL Open Font License without reserved names, so cut-down versions may be published along
with the licenses, which are copied to fonts/ too.
"""

import argparse
import hashlib
import html
import pathlib
import shutil
import sys
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont

COMMIT = "1eebfb52bde9bff564f1502304a08d7f5057038e"
SOURCES = {
    "LXGWWenKaiTC-Regular.ttf": ("lxgwwenkaitc/LXGWWenKaiTC-Regular.ttf", "4fcc5aec11cbbf737b0cfab7b63796f7f280087a7a656b2f13342cd5e5318d95"),
    "LXGWWenKaiTC-Bold.ttf": ("lxgwwenkaitc/LXGWWenKaiTC-Bold.ttf", "5c9feadfd928f3ae3860e7d001ad3d0d0c55b0157fff08cd4d51b51aca677f23"),
    "OFL-LXGWWenKaiTC.txt": ("lxgwwenkaitc/OFL.txt", "4fff27d35db0e22cd81d58da6f20e09f415cf354a3338e3cf1fc0eb9222c7174"),
    "SpaceMono-Regular.ttf": ("spacemono/SpaceMono-Regular.ttf", "95837e182baeeada83368f7748db28357f0a1b75c6b84ff7065b5edf933c8e18"),
    "SpaceMono-Bold.ttf": ("spacemono/SpaceMono-Bold.ttf", "405e73d41afb7e5906efce206a326af5c956f38e255f35421c260e861e599c59"),
    "OFL-SpaceMono.txt": ("spacemono/OFL.txt", "8e4ee42b2553e1e01504e61cb0d46d148cd8c9e5eacaa3622a7df2d4f2955b9f"),
}

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "fonts"
STYLES = ("Regular", "Bold")

# In neither font, so visitors see it in their system font, as in the app.
SYSTEM_ONLY = "▸"
NO_BREAK_SPACE = chr(0xA0)


def site_characters():
    """Printable ASCII, and every other character in the pages and scripts, comments included."""
    chars = {chr(c) for c in range(0x20, 0x7F)}
    files = [*ROOT.rglob("*.html"), *ROOT.glob("*.js")]
    if not files:
        raise SystemExit(f"No pages found in {ROOT}")
    for path in files:
        text = path.read_text(encoding="utf-8")
        chars.update(html.unescape(text) if path.suffix == ".html" else text)
    return {c for c in chars if c.isprintable() or c == NO_BREAK_SPACE} - set(SYSTEM_ONLY)


def characters_in(path):
    return set(map(chr, TTFont(path, lazy=True).getBestCmap()))


def report_missing(characters):
    """Prints what no font has. Text in Space Mono falls back to LXGW WenKai, so a character needs
    to be in only one of them, but in both weights."""
    complete = True
    for style in STYLES:
        covered = set()
        for family in ("LXGWWenKaiTC", "SpaceMono"):
            covered |= characters_in(OUTPUT / f"{family}-{style}.woff2")
        missing = sorted(characters - covered)
        if missing:
            complete = False
            print(f"{style} is missing {len(missing)}: {' '.join(missing)}")
    return complete


def fetch(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name, (path, digest) in SOURCES.items():
        file = directory / name
        if not file.exists():
            url = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl/{path}"
            print("Downloading", url)
            with urllib.request.urlopen(url) as response, open(file, "wb") as out:
                shutil.copyfileobj(response, out)
        if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
            raise SystemExit(f"{file} does not match its expected hash. Delete it and try again.")


def cut(source, characters):
    options = subset.Options()
    options.flavor = "woff2"
    options.hinting = False
    options.recalc_timestamp = False  # the same input always gives the same file
    options.name_IDs = ["*"]  # keeps the copyright and license
    options.drop_tables += ["DSIG", "meta", "vhea", "vmtx", "VORG"]  # nothing is set vertically
    font = TTFont(source, recalcTimestamp=False)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes={ord(c) for c in characters})
    subsetter.subset(font)
    font.flavor = "woff2"
    return font


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="only check that the fonts cover the text")
    parser.add_argument(
        "--source-dir",
        type=pathlib.Path,
        default=pathlib.Path.home() / "Library/Caches/AlbumAce/FontSubset",
        help="where the full fonts are kept",
    )
    arguments = parser.parse_args()
    characters = site_characters()

    if not arguments.check:
        fetch(arguments.source_dir)
        OUTPUT.mkdir(exist_ok=True)
        total = 0
        for family in ("LXGWWenKaiTC", "SpaceMono"):
            for style in STYLES:
                file = OUTPUT / f"{family}-{style}.woff2"
                cut(arguments.source_dir / f"{family}-{style}.ttf", characters).save(file)
                total += file.stat().st_size
                print(f"{file.name}: {len(characters_in(file))} characters, {file.stat().st_size / 1000:.0f} kB")
        for name in ("OFL-LXGWWenKaiTC.txt", "OFL-SpaceMono.txt"):
            shutil.copyfile(arguments.source_dir / name, OUTPUT / name)
        print(f"{total / 1000:.0f} kB in all")

    if not report_missing(characters):
        sys.exit(1)
    print(f"All {len(characters)} characters are covered.")


if __name__ == "__main__":
    main()
