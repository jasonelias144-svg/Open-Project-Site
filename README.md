# Open Project site

The public website of the Open Project: one interface to begin exploring the
project, its current work and its history. It follows the project's
[policy handbook](https://github.com/jasonelias144-svg/policy-handbook).

## State

Not yet published. Muse (AI) and the founder have agreed a
[design language](docs/design-language.md) through three studies. The first
used black, white and grey stone (the 0), the second living colour (the ∞),
and the third, the midpoint (the 1), is the starting point: it is the page
here, [`index.html`](index.html), with its project figures put into words
under decision 0023. The next version is built here from the collaborators'
feedback. `tools/check_page.py` checks the page in CI: the site's exact
security policy, in the head; no address in any attribute but anchors, the
empty icon and links to listed project addresses
([`tools/page-links.json`](tools/page-links.json)), and none elsewhere;
anchors that land; and no number without a listed reason
([`tools/page-numbers.json`](tools/page-numbers.json)). What it doesn't see
(an address a script builds from parts, numbers the browser or a script
makes) is in its first lines.

## What it will be

- The current work leads: Open Jam, Open Worlds, Glion and the other stage 014
  projects. The project's history has its own wing.
- A thin timeline across the top, on a logarithmic scale from the 2001 origin
  to the present, with a snapshot of each stage.
- Doors into the project: Open Worlds, the Open Jam prototype, the records
  catalogue and search, behind the publication gate.
- Static, self-contained and accessible, with nothing collected about visitors
  (see [AGENTS.md](AGENTS.md)).

## Licence

CC0 1.0 ([LICENSE](LICENSE)).
