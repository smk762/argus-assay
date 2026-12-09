# Architecture decision records

argus-assay's own decisions, one per file, in the MADR format that
[cortex ADR-0001](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0001-record-architecture-decisions.md) sets
out. Suite-wide decisions live in [argus-cortex's `docs/adr/`](https://github.com/smk762/argus-cortex/tree/dev/docs/adr);
assay's records build on these:

- [cortex ADR-0002](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0002-share-code-through-cortex-and-talk-over-http.md):
  share code through argus-cortex; talk across repos over HTTP.
- [cortex ADR-0005](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md):
  `dev` is the default branch; `main` only takes releases.
- [cortex ADR-0006](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0006-ci-through-argus-ci-reusable-workflows-pinned-at-v1.md):
  CI through argus-ci's reusable workflows, pinned at `@v1`.
- [cortex ADR-0007](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0007-suite-rules-catalogue-with-a-shrinking-baseline.md):
  suite-wide lint rules in argus-ci, with a per-repo baseline that only shrinks.
- [cortex ADR-0008](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0008-dragonhound-dev-is-the-only-public-copy-of-the-docs.md):
  dragonhound.dev is the only public copy of the generated docs.

Start a new record from [`0000-template.md`](0000-template.md) with the next free number, and add it to this table. An
accepted ADR is never edited: a change of mind is a new ADR that supersedes it, and only the old one's `status` and
`superseded-by` change.

The records below were backfilled by an agent from `CLAUDE.md`, `INVARIANTS.md`, `spec.md` and merged PRs (#81). They
stay `proposed` until a person accepts each one.

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](0001-the-browser-decides-nothing.md) | Argus-mint decides every status; the browser shows the record and decides nothing | proposed | 2026-11-09 |
| [0002](0002-gate-every-write-on-health-capabilities-in-the-client.md) | Gate every write on `/health.capabilities` in the API client | proposed | 2026-11-09 |
| [0003](0003-keep-the-moderator-token-in-the-tab.md) | Keep the moderator token in the tab | proposed | 2026-11-09 |
| [0004](0004-the-owner-signs-argus-mints-challenge-and-argus-mint-checks-it.md) | The owner signs argus-mint's challenge, and argus-mint checks it | proposed | 2026-11-09 |
| [0005](0005-pick-template-variables-from-lists-and-send-prompt-text-only-from-catalogue-authoring.md) | Pick template variables from lists, and send prompt text only from catalogue authoring | proposed | 2026-11-09 |
| [0006](0006-the-svg-preview-is-a-preview-and-argus-mints-png-is-reviewed.md) | The SVG preview is a preview; the PNG argus-mint bakes is what gets reviewed | proposed | 2026-11-09 |
| [0007](0007-track-argus-mints-dev-at-one-pinned-commit.md) | Track argus-mint's `dev` at one pinned commit | proposed | 2026-11-16 |
| [0008](0008-the-hosted-demo-is-a-recorded-tape-served-by-an-in-browser-argus-mint.md) | The hosted demo is a recorded tape served by an in-browser argus-mint | proposed | 2026-11-15 |
| [0009](0009-follow-modern-web-guidance-with-native-dialog-overlays-and-a-nonce-csp.md) | Follow Modern Web Guidance, with native dialog overlays and a nonce CSP live and a hash CSP static | proposed | 2026-11-12 |
| [0010](0010-deploy-the-hosted-demo-through-argus-ci-and-production-from-release-tags.md) | Deploy the hosted demo through argus-ci's pages-deploy, with production from release tags | proposed | 2026-11-25 |
| [0011](0011-enforce-each-must-never-with-a-check-and-list-them-in-invariants.md) | Enforce each must-never with a check, and list the enforced ones in INVARIANTS.md | proposed | 2026-11-16 |

`0000-template.md` is cortex's template, not a decision; its link to ADR-0001 points at cortex's record.
