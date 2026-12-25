---
status: proposed
date: 2026-11-16
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [sync, argus-mint, ci]
---

# 0007. Track argus-mint's `dev` at one pinned commit

## Context and problem

Assay's wire types are generated from argus-mint's schema, pinned in `web/schema/pins.json`. The pin started as an
argus-mint commit and moved to the `v0.2.0` tag in #10, whose `CLAUDE.md` change said to pin a release tag and a commit
only for unreleased wire work. Its demo fixture and, later, imported docs had no recorded link to that pin.

On 2026-11-13 the suite decided that each demo UI's docs, demo data and package versions track the tip of `dev`, and
nothing is pinned to an old release (argus-studio#169, "Conventions"; #16, "Sync rule"). That contradicted assay's
release-tag rule; by then argus-mint's `dev` was 10 commits past the pinned tag, including the v3 library the demo
needed (#16, comment of 2026-11-16).

## Decision drivers

- The suite's sync rule: one sync record per package (repo, `dev` sha, version, a sha256 per doc), an offline check, and
  a scheduled drift check (argus-studio#169, Approach 2; #16).
- argus-sightline already pins argus-survey by commit with docs hashes in `pins.json` (#16, comment of 2026-11-16).
- Unblocking the demo's re-record on argus-mint's v3 library, which was only on `dev` (#16; #31).

## Considered options

1. **Pin by `dev` commit; the drift job compares against `dev` HEAD.** Recommended on #16 and adopted in 4c0a9c2
   ("decided on #16").
2. **Keep release tags; import docs at the tag and flag new releases.** Option (b) on #16; not chosen. The recorded
   reason for (a): it is the newer, suite-wide decision, and it unblocks the demo refresh (#16).

## Decision

- `web/schema/pins.json`'s `mint` entry holds the repo, `tag` (a full `dev` commit sha), the schema's sha256, the
  package `version` at that commit, and a sha256 per imported doc (4c0a9c2, #36).
- A bump changes all three together, in one PR: `npm run wire:pull`, `make docs-pull`, and a re-record of `fixture/`
  (`CLAUDE.md` "Conventions", "Wire bumps"; the one-PR rule from #36). #68 is an example.
- `web/src/lib/sync.test.ts` (in `make check`) fails when the pin isn't a full sha with a version, when the fixture's
  `health.json` or a draft's `made_with` names another version, when a doc doesn't match its hash, or when
  `web/docs/mint/` holds an unpinned file (#36). `wire:check` holds the generated types (`INVARIANTS.md`).
- `.github/workflows/mint-drift.yml` runs daily and opens or updates an issue when argus-mint's `dev` moves past the pin
  (#36), for example #52, #66, #69.

## Consequences

- Good: the types, the docs at `/docs` and the demo's "Made with" line all name the same argus-mint (#36).
- Bad: every argus-mint `dev` commit makes the pin "behind"; a bump that needs a re-record waits for one, and new
  renders need the maintainer's approval (`CLAUDE.md` "Wire bumps"; #54 was drafted until its re-record).
- Bad: drift is reported as an issue, not fixed; #69 is open at the time of writing.
- #10's release-tag rule was replaced; its pin is history.

## When to revisit

Not recorded.

## Sources

Backfilled on 2026-12-06 (#81), after the decision, from the sources below. It is dated by assay's own decision (the
comment on #16 and 4c0a9c2, 2026-11-16); the suite rule it follows is from 2026-11-13. The decision is in force on
`dev`; this record stays `proposed` until a person accepts it ([README](README.md)).


- smk762/argus-studio#169 (the suite's sync rule, 2026-11-13).
- smk762/argus-assay#16 (the sync rule for assay; the decision comment of 2026-11-16).
- smk762/argus-assay#10 (pin `v0.2.0`, release-tag rule), smk762/argus-assay#31, 4c0a9c2 (pin by `dev` commit),
  smk762/argus-assay#35 (pin `aba0d2f` and the re-record reach `dev`).
- smk762/argus-assay#36 (docs hashes, `sync.test.ts`, `mint-drift.yml`, one-PR rule), smk762/argus-assay#68 (a bump
  with its re-record).
- smk762/argus-assay#52, smk762/argus-assay#66, smk762/argus-assay#69 (drift issues).
- `CLAUDE.md` "Conventions" ("Wire bumps"); `INVARIANTS.md` (the pin row).
