# Downloads

The files the site offers to download from its menu. A browser saves a
file from a link marked `download` only when the file comes from the same
site, so the outputs' files are copied here from the project's public
repositories.

Each file is a byte-for-byte copy of a file in a public repository of the
project, at the commit given in [`MANIFEST.json`](MANIFEST.json), with its
size and SHA-256. `tools/check_downloads.py` checks them in CI, and its
`--remote` option fetches each source at its commit and compares.

- **Art of Peace and the Strategist** (record 009-13): from Open Worlds'
  library. Before it was offered here, four independent readers read all
  of it, every line, for anything private, and found nothing
  (2027-01-01).
- **A Mathematical Theory of Opposites**, Revision 20: from Open Inquiry's
  library. These are the complete illustrated PDF, the reversible
  Markdown, and the final master, which the book's public guide calls the
  reference text.
- **The Living Codex**, Parts LIX and LX: the excerpt's own plain text in
  `codex/source/` (see its README), listed in the manifest too.

To update a file, copy the new version from its repository, change its
entry (commit, size, SHA-256), and run the check. That is a reviewed
change, like any other.

Licence: each file keeps its own repository's licence, CC0 1.0 for all of
these.
