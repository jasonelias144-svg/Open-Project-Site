# Open Project site

The public website of the Open Project: one interface to begin exploring the
project, its current work and its history. It follows the project's
[policy handbook](https://github.com/jasonelias144-svg/policy-handbook).

## State

Published with GitHub Pages from the founder's own account since
31 December 2026; its address is https://open-project.ai (STATUS.md,
"Live", has the release check). Muse (AI) and the founder have agreed a
[design language](docs/design-language.md) through three studies. The first
used black, white and grey stone (the 0), the second living colour (the ∞),
and the third, the midpoint (the 1), is the starting point: it is the page
here, [`index.html`](index.html), with its project figures put into words
under decision 0023. The next version is built here from the collaborators'
feedback. `tools/check_page.py` checks the page in CI, as a guard against
ordinary mistakes that would break the site's rules: the site's exact security policy,
in the head; no address in an attribute but anchors, the empty icon and links
to listed project addresses ([`tools/page-links.json`](tools/page-links.json));
no inline handlers; none of the plain ways to reach another site; anchors
that land; and no number without a listed reason
([`tools/page-numbers.json`](tools/page-numbers.json)). Other pages of this
site that the homepage links to are listed in `tools/page-links.json` under
`"pages"`, and must exist. The check reads the page as
Python's HTML parser does; what it can't see (markup a browser reads
differently, numbers the browser or a script makes, an address a script
builds) is in its first lines, and is left to review and to the policy,
as is a page written to get round the check.

## The Living Codex

[`codex/`](codex/index.html) publishes two Parts of *The Living Codex*, the
founding text of the project's official records (stage 002): Part LIX,
Identity, and Part LX, Communion, with a contents page. Their words are
unchanged from the record; only the layout is the site's. Every page says
who wrote the text and which record lines it shows. The rest of *The Living
Codex* is not published yet.

The pages are written by `tools/build_codex.py` from the plain text in
`codex/source/`: lines 97,828 to 102,533 of the record
`002-The_Living_Codex-full`. [`codex/source/README.md`](codex/source/README.md)
gives the record's size and SHA-256, and says that each Part was read in
full by a different independent reader, and nothing private was found. The
builder pins the text's SHA-256. Its `--check` rebuilds the pages in CI and
fails on any difference, and on any other file, or any symbolic link, in
`codex/`.

## Downloads

The menu's outputs that have pages or files open small choices: read an
output on this site where it has pages, download it where a file exists
(.txt, .pdf or .md), or open it on GitHub. A browser only saves a file
from a `download` link when the file comes from the same site. The Living
Codex's .txt is the excerpt's own file in `codex/source/`; the other
outputs' files are copied into [`downloads/`](downloads/README.md) from
the project's public repositories, each pinned by commit and SHA-256.
All are listed in [`downloads/MANIFEST.json`](downloads/MANIFEST.json)
and checked by `tools/check_downloads.py`. The
[downloads' README](downloads/README.md) says who made each file (for
the Living Codex, it points to the excerpt's credit line).

## What it will be

- The current work leads: Open Jam, Open Worlds, Glion and the other stage 014
  projects. The project's history has its own wing.
- A thin timeline across the top, on a logarithmic scale from the 2001 origin
  to the present, with a snapshot of each stage.
- Doors into the project: Open Worlds, the Open Jam prototype, the records
  catalogue and search, behind the publication gate.
- Static, self-contained and accessible. The page collects nothing about
  visitors; GitHub Pages, which hosts it, logs and stores each visitor's IP
  address for security, and the page's footer says so (see
  [AGENTS.md](AGENTS.md)).

## Licence

CC0 1.0 ([LICENSE](LICENSE)).
