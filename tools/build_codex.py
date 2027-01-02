r"""Build the Living Codex excerpt pages from the book's exact text.

The Living Codex is the project's founding text (stage 002). At the
founder's word (relayed by Muse, 2026-12-31 Pacific: "I want, at least this,
accessible day one. I do believe The Living Codex still needs much further
study."), two of its Parts are published now: Part LIX, Identity, and Part
LX, Communion. Their text is kept as received, word for word, in
codex/source/the-living-codex-parts-lix-lx.txt: lines 97,828 to 102,533 of
the record 002-The_Living_Codex-full (codex/source/README.md gives its size
and SHA-256). The rest of the Codex is not in this repository. This script turns that text into static pages under
codex/: one page for each Part, and a contents page. Nothing in the text is
changed: each line's words are carried over as they are, HTML-escaped,
headings included. Only the layout is the site's: a line of "⸻" becomes a
rule, a block of "* " lines a list, a numbered section line a heading.

    python3 -I tools/build_codex.py          write the pages
    python3 -I tools/build_codex.py --check  exit 1 if a page differs

CI runs --check and tools/test_build_codex.py, so the pages always match
the source and keep the site's rules: no request to any other site, and
every link on a page lands.
"""
import hashlib
import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "codex" / "source" / "the-living-codex-parts-lix-lx.txt"
OUT = ROOT / "codex"
SOURCE_SHA256 = "2594b400c96ff0459123488ba5eadf34aa074df422aa0ce0d40e4052e53c460c"

POLICY = ("default-src 'none'; style-src 'unsafe-inline'; img-src data:; "
          "base-uri 'none'; form-action 'none'")

# The record whose lines the source is, as the footer names it, and the
# record line the source's first line is. Each Part's range follows from
# where it starts in the source.
RECORD = "002-The_Living_Codex-full"
FIRST_LINE = 97828

# The book's subtitle, exactly as line 3 of that record has it (outside the
# pinned source, so a test compares it with codex/source/README.md).
SUBTITLE = "A Practical Handbook for SEEING, ACCEPTING, and LOVING All as It Is"
COUNT_WORDS = {1: "One", 2: "Two", 3: "Three"}

# Who wrote the text (the handbook's writing standard and decision 0008: say
# who wrote what, and name AI contributors). Every page carries it, and the
# build refuses to run without it. The founder's wording, 2 January 2027: ChatGPT
# wrote the text, from a small original version by DeepSeek, and he produced it
# ("ChatGPT wrote it. Based on an original small version from DeepSeek. Both
# resulted from numerous hours or days of conversations, but neither were written
# by me"; "I feel ok taking credit as a producer or director. Not the source.").
CREDIT = "Written by ChatGPT in August 2026, based on a small original version from DeepSeek. Produced by Jason Skophammer."

# The site's palette (index.html): black text on a light ground, white or
# light grey on a dark one; links in the text colour, underlined in purple.
CSS = """
:root{color-scheme:light dark;--paper:#f6f4ef;--ink:#000;--ink2:#26262a;--grey:#565a60;--line:#d6d2c7;--purple:#6a4fa3}
@media (prefers-color-scheme:dark){:root{--paper:#1e1b21;--ink:#f5f4f0;--ink2:#dedcd6;--grey:#b9b7b1;--line:#2f2c36}}
*{box-sizing:border-box}
html{background:var(--paper);color:var(--ink)}
body{margin:0;font:1.08rem/1.8 Georgia,"Times New Roman",serif}
a{color:var(--ink);text-decoration:underline;text-decoration-color:var(--purple);text-underline-offset:4px}
.wrap{max-width:38rem;margin:0 auto;padding:1.4rem 1.3rem 5rem}
nav.top,nav.pager{font:.86rem/1.5 system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:.4rem 1.2rem;justify-content:space-between;border-bottom:1px solid var(--line);padding:.6rem 0}
nav.top a,nav.pager a{padding:.35rem 0}
nav.pager{border-bottom:0;border-top:1px solid var(--line);margin-top:4rem}
.kicker{font:.8rem/1.4 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--grey);margin:2.4rem 0 .3rem}
.kicker+.kicker{margin-top:0;text-transform:none;letter-spacing:.02em}
.credit{font:.9rem/1.6 system-ui,sans-serif;color:var(--grey);margin:0 0 1.4rem}
h1{font-size:1.9rem;line-height:1.25;margin:.2rem 0 1.4rem;font-weight:normal}
h2{font-size:1.3rem;line-height:1.35;margin:3.6rem 0 1rem;font-weight:normal}
h3{font-size:1.1rem;margin:2.6rem 0 .8rem;font-weight:normal}
p{margin:0 0 1.3em}
details.toc{font:.9rem/1.6 system-ui,sans-serif;border:1px solid var(--line);padding:.5rem .9rem;margin:1.2rem 0 2.4rem}
details.toc ol{padding-left:0;margin:.4rem 0;list-style:none}
details.toc:not([open])>ol{display:none}
ol.parts{padding-left:0;list-style:none}
ol.parts li{margin:.6rem 0}
ol.parts .p{font:.78rem/1.4 system-ui,sans-serif;color:var(--grey);letter-spacing:.05em;text-transform:uppercase;display:block}
hr{border:0;border-top:1px solid var(--line);margin:3rem auto;width:30%}
pre{font:.9rem/1.4 ui-monospace,monospace;overflow-x:auto;white-space:pre}
table{border-collapse:collapse;font-size:.95rem;margin:1.2rem 0;display:block;overflow-x:auto}
th,td{border:1px solid var(--line);padding:.35rem .6rem;text-align:left;vertical-align:top}
ul{padding-left:1.2rem;margin:0 0 1.3em}
li{margin:.25rem 0}
.note{font:.9rem/1.6 system-ui,sans-serif;color:var(--grey)}
footer{font:.82rem/1.6 system-ui,sans-serif;color:var(--grey);border-top:1px solid var(--line);margin-top:3rem;padding-top:1rem}
footer a{color:var(--grey)}
"""

PART_RE = re.compile(r"^PART ([IVXLC]+) — (.+)$")
CHAPTER_RE = re.compile(r"^Chapter (\d+)$")
SECTION_RE = re.compile(r"^(\d+(?:\.\d+)+) (\S.*)$")
ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}


def roman_value(s):
    total = 0
    for i, ch in enumerate(s):
        v = ROMAN[ch]
        total += -v if i + 1 < len(s) and ROMAN[s[i + 1]] > v else v
    return total


def esc(s):
    return html.escape(s, quote=True)


def parse(text):
    """Split the text into its Parts.

    Each Part: number (roman and its value), title, chapter number, chapter
    title, body lines. The body is everything up to the next PART line.
    """
    lines = text.split("\n")
    end_of_text = len(lines) - 1 if text.endswith("\n") else len(lines)
    starts = [i for i, l in enumerate(lines) if PART_RE.match(l)]
    if not starts or any(l.strip() for l in lines[:starts[0]]):
        raise ValueError("the text must begin with a PART line")
    parts = []
    for k, s in enumerate(starts):
        e = starts[k + 1] if k + 1 < len(starts) else end_of_text
        roman, ptitle = PART_RE.match(lines[s]).groups()
        rest = lines[s + 1:e]
        idx = [j for j, l in enumerate(rest) if l.strip()]
        # skip a separator between the PART line and "Chapter N"
        j = 0
        while rest[idx[j]].strip() == "⸻":
            j += 1
        m = CHAPTER_RE.match(rest[idx[j]].strip())
        if not m:
            raise ValueError(f"Part {roman}: no 'Chapter N' line")
        ctitle = rest[idx[j + 1]].strip()
        body = rest[idx[j + 1] + 1:]
        parts.append({"n": roman_value(roman), "roman": roman, "ptitle": ptitle,
                      "part_line": lines[s].strip(), "chapter_line": rest[idx[j]].strip(),
                      "chapter": int(m.group(1)), "ctitle": ctitle, "body": body,
                      "first": s, "last": e - 1})
    return parts


def blocks(lines):
    out, cur = [], []
    for l in lines:
        if l.strip() == "":
            if cur:
                out.append(cur)
                cur = []
        else:
            cur.append(l.rstrip("\r"))
    if cur:
        out.append(cur)
    return out


def section_id(num):
    return "s-" + num.replace(".", "-")


def render_body(lines):
    """Turn a Part's body into HTML, block by block, and list its sections."""
    html_out, sections, bullets = [], [], []

    def flush():
        if bullets:
            html_out.append("<ul>" + "".join(f"<li>{esc(b)}</li>" for b in bullets) + "</ul>")
            bullets.clear()

    for b in blocks(lines):
        if all(x.startswith("* ") for x in b):
            bullets.extend(x[2:] for x in b)
            continue
        flush()
        if len(b) == 1 and b[0].strip() == "⸻":
            html_out.append("<hr>")
            continue
        m = SECTION_RE.match(b[0]) if len(b) == 1 else None
        if m:
            num, title = m.groups()
            sections.append((num, title))
            tag = "h2" if num.count(".") == 1 else "h3"
            html_out.append(f'<{tag} id="{section_id(num)}">{esc(num)} {esc(title)}</{tag}>')
            continue
        if any("\t" in x for x in b) and sum("\t" in x for x in b) >= 2:
            rows = [x.split("\t") for x in b]
            head, body_rows = rows[0], rows[1:]
            t = "<table><thead><tr>" + "".join(f"<th>{esc(c)}</th>" for c in head) + "</tr></thead><tbody>"
            t += "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>" for r in body_rows)
            html_out.append(t + "</tbody></table>")
            continue
        if any(x.startswith("  ") for x in b):
            html_out.append("<pre>" + esc("\n".join(b)) + "</pre>")
            continue
        html_out.append("<p>" + "<br>\n".join(esc(x) for x in b) + "</p>")
    flush()
    return "\n".join(html_out), sections


def page(title, body, description):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="{POLICY}">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="data:,">
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<style>{CSS}</style>
</head>
<body>
<div class="wrap">
{body}
</div>
</body>
</html>
"""


def record_lines(first, last):
    """Source lines first..last (0-based) as the record's line numbers."""
    return f"{FIRST_LINE + first:,} to {FIRST_LINE + last:,}"


def footer(what, where):
    """what: the Parts this page shows; where: their record lines (and, on
    the contents page, the subtitle's)."""
    return (f'<footer><p>{esc(CREDIT)} From <i>The Living Codex</i>, the founding text of the project\'s '
            f'official records (stage 002). {what}: record {esc(RECORD)}, {where}. '
            'The words are unchanged from the record; only the layout is the site\'s. '
            'Dedicated to the public domain (CC0). '
            'The rest of <i>The Living Codex</i> is not published yet. '
            '<a href="source/the-living-codex-parts-lix-lx.txt">The plain text of Parts LIX and LX</a> and '
            '<a href="source/README.md">where it comes from</a> (plain text).</p>'
            '<p><a href="../index.html">The Open Project</a> · <a href="index.html">Contents</a></p></footer>')


def part_file(n):
    return f"part-{n:02d}.html"


def build(text):
    parts = parse(text)
    pages = {}
    for i, p in enumerate(parts):
        body_html, sections = render_body(p["body"])
        prev_a = (f'<a href="{part_file(parts[i - 1]["n"])}" rel="prev">← Part {parts[i - 1]["roman"]}</a>'
                  if i > 0 else '<span></span>')
        next_a = (f'<a href="{part_file(parts[i + 1]["n"])}" rel="next">Part {parts[i + 1]["roman"]} →</a>'
                  if i + 1 < len(parts) else '<span></span>')
        top = (f'<nav class="top" aria-label="The Living Codex"><a href="index.html">The Living Codex · contents</a>'
               f'{prev_a}{next_a}</nav>')
        toc = ""
        if sections:
            # The book numbers its sections (59.1, 59.2, ...), so the list
            # shows no markers of its own; role="list" keeps it a list for
            # screen readers that drop the role when markers are hidden.
            toc = ('<details class="toc"><summary>In this chapter</summary><ol role="list">'
                   + "".join(f'<li><a href="#{section_id(num)}">{esc(num)} {esc(t)}</a></li>' for num, t in sections)
                   + "</ol></details>")
        # The Part and Chapter lines as the source has them; the chapter's
        # title is the page's heading.
        body = (top + f'\n<p class="kicker">{esc(p["part_line"])}</p>'
                + f'\n<p class="kicker">{esc(p["chapter_line"])}</p>'
                + f'\n<h1>{esc(p["ctitle"])}</h1>\n<p class="credit">{esc(CREDIT)}</p>\n' + toc + "\n" + body_html
                + f'\n<nav class="pager" aria-label="Pages">{prev_a}<a href="index.html">Contents</a>{next_a}</nav>\n'
                + footer(f"Part {p['roman']}", "lines " + record_lines(p["first"], p["last"])))
        pages[part_file(p["n"])] = page(f'Chapter {p["chapter"]}: {p["ctitle"]} · The Living Codex', body,
                                        f'The Living Codex, Part {p["roman"]}: {p["ptitle"].title()}.')
    items = "".join(
        f'<li><a href="{part_file(p["n"])}"><span class="p">{esc(p["part_line"])}</span>'
        f'Chapter {p["chapter"]}: {esc(p["ctitle"])}</a></li>' for p in parts)
    names = [f"Part {p['roman']}, {p['ptitle'].title()}" for p in parts]
    # "Part LIX, Identity, and Part LX, Communion": with a comma before "and",
    # since each name already has one.
    named = names[0] if len(names) == 1 else ", ".join(names[:-1]) + ", and " + names[-1]
    intro = (
        '<nav class="top" aria-label="Site"><a href="../index.html">← The Open Project</a></nav>'
        '<p class="kicker">Stage 002 · the founding text</p>'
        '<h1>The Living Codex</h1>'
        f'<p><i>{esc(SUBTITLE)}</i></p>'
        f'<p class="credit">{esc(CREDIT)}</p>'
        '<p><i>The Living Codex</i> is where the project\'s official records begin: stage 002 in '
        '<a href="../index.html#history">the project\'s history</a>. '
        f'{COUNT_WORDS.get(len(parts), str(len(parts)))} of its Parts are published here: {esc(named)}. '
        'The rest of <i>The Living Codex</i> is not published yet.</p>'
        '<h2>Contents</h2>'
        f'<ol class="parts">{items}</ol>'
        + footer("Parts " + " and ".join(p["roman"] for p in parts),
                 "lines " + record_lines(parts[0]["first"], parts[-1]["last"]) + "; the subtitle: line 3"))
    pages["index.html"] = page("The Living Codex · The Open Project", intro,
                               "The Living Codex, the founding text of the Open Project's records: Parts LIX and LX.")
    return pages


# Every file codex/ may hold: the built pages, the source and its README.
KEPT = {"source/the-living-codex-parts-lix-lx.txt", "source/README.md"}


def main(argv):
    if not CREDIT or not CREDIT.strip():
        print("no credit line: every page says who wrote the text (CREDIT)")
        return 1
    raw = SOURCE.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != SOURCE_SHA256:
        print(f"the source is not the published text: sha256 {digest}")
        return 1
    pages = build(raw.decode("utf-8"))
    check = "--check" in argv
    bad = 0
    # Nothing else under codex/, at any depth (Pages would serve it), and no
    # links: checked before anything is written, so a page name that is a
    # link is never written through to somewhere else.
    allowed = set(pages) | KEPT
    for path in sorted(OUT.rglob("*")):
        rel = path.relative_to(OUT).as_posix()
        if path.is_symlink():
            print(f"codex/{rel} is a link; nothing under codex/ may be one")
            bad += 1
        elif path.is_file() and rel not in allowed:
            print(f"codex/{rel} is not built from the source or kept with it")
            bad += 1
    if bad and not check:
        print(f"wrote 0 pages: {bad} problem(s)")
        return 1
    for name, content in sorted(pages.items()):
        path = OUT / name
        data = content.encode("utf-8")
        if check:
            # Byte for byte, as the pages are committed and served.
            if not path.exists() or path.read_bytes() != data:
                print(f"codex/{name} doesn't match the source; run python3 -I tools/build_codex.py")
                bad += 1
        else:
            path.write_bytes(data)
    print(f"{'checked' if check else 'wrote'} {len(pages)} pages: {bad} problem(s)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
