# Downloads

The files the site offers to download from its menu. A browser saves a
file from a link marked `download` only when the file comes from the same
site, so the outputs' files are copied here from the project's public
repositories, except the Living Codex excerpt's own plain text, which is
kept in `codex/source/` (below).

Each copy is a byte-for-byte copy of a file in a public repository of the
project, at the commit given in [`MANIFEST.json`](MANIFEST.json), with its
size and SHA-256. `tools/check_downloads.py` checks them in CI, and its
`--remote` option fetches each source at its commit and compares.

- **Art of Peace and the Strategist** (project 009-13): from Open Worlds'
  library.
  - *Who wrote it:* "The book is the founder's, made in the founder's
    conversations with ChatGPT" (Open Worlds' library README). It was
    made with AI, and is marked so here.
  - *Read for privacy:* before it was offered here, four independent
    readers each read a quarter of it in full, so every line was read
    once, for anything private; none found anything (Open-Project-Site
    #22, 2027-01-01).
  - *How the site's rule for record text is met:* the rule is "Record
    text appears only from reviewed public editions, behind the
    publication gate" (AGENTS.md). This copy is offered as the book's own
    public edition: it is a finished book with no conversation turns,
    public in Open Worlds by the founder's word of 2026-11-17 ("Yeah, the
    book is public domain."), and read as above. The founder's
    confirmation of it as the public edition is part of his confirmation
    of this change (Open-Project-Site #22).
- **A Mathematical Theory of Opposites**, Revision 20: from Open Inquiry's
  library.
  - *Who wrote it:* "Jason Elias is the name of the group that made this
    book, as Nicolas Bourbaki was the name of a group of mathematicians.
    Its members are Jason, the one human member, and three AI systems:
    DeepSeek, ChatGPT and Claude." Jason conceived it, directed the work
    and made every decision; DeepSeek drafted earlier versions of parts
    of the text, and a parallel draft of the appendices; ChatGPT drafted,
    edited and typeset this version and drew its figures; Claude reviewed
    the text, the mathematics, the figures and the build (the book's page
    "How this book was made").
  - *The three files:* the complete illustrated PDF; the reversible
    Markdown, which the book's Revision 20 notes
    (`library/opposites/source/README_REVISION_20.md`) call the
    machine-readable edition, whose recovery check reproduces the final
    master exactly; and the final master, which the book's public guide
    (`library/opposites/PUBLIC-GUIDE.md`) calls the reference text.
- **The Living Codex**, Parts LIX and LX: the excerpt's own plain text in
  `codex/source/`, listed in the manifest too. Who wrote it is not
  repeated here: see the credit line in `codex/source/README.md` ("Who
  wrote it"), which also says where the lines come from.

To update a file, copy the new version from its repository, change its
entry (commit, size, SHA-256), and run the check. That is a reviewed
change, like any other.

Licence: each file keeps its own repository's licence, CC0 1.0 for all of
these. A Mathematical Theory of Opposites quotes outside sources; as the
book says, "Quotations from outside sources keep their own terms."
