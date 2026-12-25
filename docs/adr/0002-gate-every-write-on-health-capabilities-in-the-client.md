---
status: proposed
date: 2026-11-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [api, capabilities, lint]
---

# 0002. Gate every write on `/health.capabilities` in the API client

## Context and problem

Argus-mint says what it will do in `/health.capabilities`: moderate, owner review, publish, render samples, author the
catalogue and so on (`spec.md`, from b5985c5). A server may have a capability off, for example owner review when no
SIWE domain is set (`DraftView.tsx`). A page that sent a write anyway would get a refusal it could have known about,
and a control that a component forgot to disable would still reach the wire.

The first commit gated each write in `web/src/lib/api.ts`, but its test listed three writes, so a new ungated write
would have passed (#40, "Partial").

## Decision drivers

- "It disables what the server won't do, and checks again in the API client before sending a write" (`spec.md`, from
  b5985c5).
- The capability comes from argus-mint, not the browser (`CLAUDE.md` rule 1; ADR 0001).
- A check that lists writes by name misses the next one (#40).

## Considered options

1. **One gate in the API client, before every fetch, with components also disabling controls.** Chosen in b5985c5.
2. **Other options.** Not recorded.

## Decision

- Every write in `lib/api.ts` starts with `await requireCapability("<capability>")`. It reads the memoised `/health`
  (fetching it once if needed) and throws `CapabilityRefused` (a 403 `ApiError`) before the request is sent
  (`CLAUDE.md` rule 2, from b5985c5).
- Components disable controls up front and say why, but the client is the guarantee (`CLAUDE.md` rule 2).
- The owner's signed writes are gated as the moderator's are: `ownerChallenge` and `ownerReview` on `owner_review`,
  `ownerEditChallenge` and `ownerEdit` on `edit_text` (`api.ts`; #45).
- A teaser project's file writes (`saveProjectFile`, `reviewProjectFile`) are gated first on `author_catalogue`. Each
  teaser-layer write has its own capability: `startBackgrounds` and `reviewBackground` on `backgrounds`,
  `makeTeaserDraft` on `teasers`, `startTrainingStep` on `identity_training`, and `rerunIdentityCheck` on
  `identity_check` and `moderate` (#53, #54).
- `rules.test.ts` "every write is gated on /health before it reaches the wire (rule 2)" finds every function in
  `api.ts` that posts, apart from the two preview endpoints (`frameLayout`, `previewFrame`), and requires the gate
  before the post. It fails on a new writer under a project until that writer is listed with its gate, and on any
  request to argus-mint made outside `api.ts` (#45, #54).
- `api.test.ts` checks the behaviour: "writes are gated on /health before they reach the wire", "teaser project writes
  are gated on author_catalogue", "a teaser's layers are gated on their own capabilities" (#54).

## Consequences

- Good: a write that the last `/health` read shows switched off never leaves the browser, whatever a component does
  (#45). Between reads, argus-mint's own refusal is the guarantee (below).
- Good: the source check finds writers by shape, so a new one is covered without updating a list. Removing
  `publishDraft`'s gate was shown to fail it (#45).
- Bad: the gate is only as fresh as the last `/health` read (`MintProvider` polls it every 15 s), so a capability
  switched off since then still reaches the wire. Argus-mint refuses a write it won't do: it is the authority, and the
  client's gate only saves the request.

## When to revisit

Not recorded.

## Sources

- b5985c5 (first commit: `requireCapability`, `CapabilityRefused`, `CLAUDE.md` rule 2, `spec.md` "The server is the
  product").
- smk762/argus-assay#40, smk762/argus-assay#45 (the old test covered three writes; the source check).
- smk762/argus-assay#53, smk762/argus-assay#54 (the teaser project and layer gates).
- `CLAUDE.md` "Rules" 2; `INVARIANTS.md` (the write, project write and teaser-layer rows); `web/src/lib/api.ts`,
  `web/src/lib/api.test.ts`, `web/src/lib/rules.test.ts`.
