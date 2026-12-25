---
status: proposed
date: 2026-11-15
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [demo, static]
---

# 0008. The hosted demo is a recorded tape served by an in-browser argus-mint

## Context and problem

A live assay needs a running argus-mint, and behind it darkroom on a GPU, IPFS and a chain RPC (#16,
"The demo"). A public demo at assay.dragonhound.dev could run none of that, must not reach an argus-mint, and must not
ask a visitor's wallet to sign (#28).

## Decision drivers

- Follow argus-cull's recorded demo: pure static files replaying a data tape (#28).
- Nothing on the tape may carry an unlisted address or a secret (#28; `INVARIANTS.md`).
- The demo should show real output: real renders and model-written bios, not stand-ins (#30).
- The in-browser argus-mint and the mock had already drifted once (#42).

## Considered options

1. **A static export (`make pages`) that answers every argus-mint call in the browser from a tape.** Chosen in #28.

No other options are recorded.

## Decision

- `scripts/make_tape.mjs` (`make tape`) turns `fixture/` into `web/public/data-tape/`. It refuses an address not on its
  `ADDRESSES` allowlist and anything that looks like a key, token, RPC URL, LAN address, internal hostname or home path
  (#28), matching key and token names only as field names (#30). It also refuses images with text metadata, scans font
  names and makes a final pass over the whole tape (#83).
- `web/src/lib/demoMint.ts` serves the tape in the browser and mirrors `scripts/mock_mint.mjs`; they change together
  (#28; `CLAUDE.md` "Static demo"). `web/src/lib/parity.test.ts` starts the mock and asks both the same requests (#46,
  closing #42).
- Reviews, the card editor, publish and catalogue decisions work until reload. Drafts and samples can't be made, the
  frame preview is hidden, and teaser projects and their layers are read-only (#28; `spec.md` "Demo mode").
- Wallet buttons are hidden and the demo owner signs instead (#28). `wallet.test.ts` "never asks a wallet, even one the
  page has injected" holds it (`INVARIANTS.md`).
- `web/scripts/check-static.mjs` fails the build when a page references argus-mint's port or the `/mint` proxy, lacks
  its CSP, or misses a tape page or file; `static.test.ts` "reads only the tape" holds the client (`INVARIANTS.md`).
- `fixture/` is recorded by `scripts/record_demo.py` against argus-mint's real server, with darkroom and Ollama for a
  Recorded tape, after the maintainer approves the renders (#30, #34; `docs/demo-recording.md`). It carries only
  argus-mint's neutral example project, `example-teasers` (#53; `docs/demo-recording.md` "Teaser projects");
  `static.test.ts` checks the tape holds only that project.
- `pages.yml` deploys `dev` commits that pass CI to staging and a `v*` tag to production (#73, #80).

## Consequences

- Good: no request from the demo reaches an argus-mint or a wallet (#28; `INVARIANTS.md`).
- Good: parity found a real drift at once: the mock listed drafts oldest first (#46).
- Bad: showing a newer argus-mint means re-recording, and new renders need the maintainer's approval
  (`docs/demo-recording.md`; [ADR-0007](0007-track-argus-mints-dev-at-one-pinned-commit.md)).
- Bad: what needs a GPU, a wallet or authoring is off or read-only in the demo (`spec.md` "Demo mode").

## When to revisit

Not recorded.

## Sources

- smk762/argus-assay#28 (the static build, the tape, the allowlist, what is off).
- smk762/argus-assay#30 (the first real recording), smk762/argus-assay#34 (re-recorded on argus-mint 0.2.2).
- smk762/argus-assay#42, smk762/argus-assay#46 (`parity.test.ts`).
- smk762/argus-assay#53 (the demo project must be neutral), smk762/argus-assay#83 (tape metadata and final scan).
- smk762/argus-assay#73, smk762/argus-assay#80 (deploy).
- smk762/argus-assay#16 (what a live mint needs).
- `CLAUDE.md` "Layout" and "Static demo"; `INVARIANTS.md` (the demo and tape rows); `docs/demo-recording.md`;
  `spec.md` "Demo mode".
