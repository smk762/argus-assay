---
status: proposed
date: 2026-11-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [review, status, lint]
---

# 0001. Argus-mint decides every status; the browser shows the record and decides nothing

## Context and problem

Assay is the review UI for argus-mint: people check each card before it is pinned or signed, and each template, frame
and bio template before any card uses one (`spec.md`, from b5985c5). Argus-mint works out who still has to review a
draft, whether it is approved, and what the server will do. A page that counted reviews or built a status itself could
show a draft as approved, or offer a review step, when argus-mint has not reached that point.

The rule was in the first commit's `CLAUDE.md` (rule 1) and `spec.md` but nothing checked it. When the "Must never
happen" table was written, this row was one of three marked UNENFORCED (#40, #45), with a follow-up issue naming what
would break it: "`d.reviews.every(…) ? "approved"` or a filter on `reviews` instead of `status`/`awaiting`" (#41).

## Decision drivers

- "The server is the product. ... It decides nothing. Statuses, who is still to review, and what the server can do
  (`/health.capabilities`) all come from argus-mint. It shows the record, without reclassifying anything" (`spec.md`,
  from b5985c5).
- Showing the record is a rule of its own: render and bio attempts, reviews with their notes, and hashes are all shown,
  and a status always has a mark and a word as well as a colour (`CLAUDE.md` rule 7, from b5985c5).
- An unchecked rule should get a check, not more prose (#40).

## Considered options

1. **Read every status, `awaiting` and capability from argus-mint, and ban the shapes of a derived status in a source
   test.** Chosen: the rule in b5985c5, the check in #46.
2. **An argus-ci suite rule instead of a test in this repo.** Named in #41 as an alternative (smk762/argus-ci#16). The
   sources don't record why the repo test was picked.

## Decision

- A draft's status and `awaiting`, a catalogue file's status and `/health.capabilities` come from argus-mint. The page
  doesn't derive a status and doesn't skip a review step (`CLAUDE.md` rule 1).
- Each review panel in `app/drafts/[id]/DraftView.tsx` is shown only behind `moderatorCanReview(d.status, d.awaiting)`,
  `ownerCanReview(...)` or `d.status !== "approved"` (publish). Those guards in `lib/status.ts` read only `status` and
  `awaiting` (#46).
- `rules.test.ts` "the browser decides nothing (rules 1, 5)" fails on a `.status =` or `.awaiting =` assignment, a
  `status: "…"` or `awaiting: [` literal, a push to `awaiting`, or `reviews.every/some/filter/find/reduce`. It also
  pins the panel guards. `lib/demoMint.ts` is exempt because it is the server in the hosted demo (#46).
- The teaser layers follow the same rule: only the training step argus-mint names as `next` is run, the tracker counts
  nothing and shows each stage from `stages[key]`, and the identity check is offered again only for a pending teaser.
  Each has its own test in the same block (#54; `INVARIANTS.md`).
- Every status map in `lib/status.ts` has a mark and a word, and no `.tsx` renders a bare `{x.status}`
  (`rules.test.ts` "a status has a mark and a word (rule 7)", from #45).

## Consequences

- Good: the page can't show a draft as further along than argus-mint has recorded, and the common ways to try fail
  `make check`. The check was shown to fail when the owner panel's guard was replaced by a review tally (#46).
- Good: writing the rule-7 check found five bare status renders, which were fixed (#45).
- Bad: the check matches source shapes (`rules.test.ts`), so a status worked out in a shape it doesn't list would pass
  it; review covers the rest.

## When to revisit

Not recorded.

## Sources

- b5985c5 (first commit: `spec.md` "The server is the product"; `CLAUDE.md` rules 1 and 6, now 7).
- smk762/argus-assay#40, smk762/argus-assay#45 (the must-never table; the rule-7 check).
- smk762/argus-assay#41, smk762/argus-assay#46 (the "decides nothing" check).
- smk762/argus-assay#54 (the training step, tracker and identity-check rows).
- `CLAUDE.md` "Rules" 1 and 7; `INVARIANTS.md` (the first row and the teaser-layer rows); `web/src/lib/rules.test.ts`.
