---
status: proposed
date: 2026-11-16
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [process, docs, testing]
---

# 0011. Enforce each must-never with a check, and list the enforced ones in INVARIANTS.md

## Context and problem

Assay's rules were spread through CLAUDE.md's gotchas, and nothing showed which of them a check would catch. Reading
`dev` found most rules unenforced: the browser deciding nothing, no free-text prompts, the token staying in the tab, a
status with a mark and a word, overlays only through `Modal.tsx`, and demo/mock parity. The write gate was tested on
only three writes, so a new ungated write would pass (#40).

One of those rules had already drifted: `demoMint.ts` and `mock_mint.mjs` had to be fixed by hand in #38 (#42).

## Decision drivers

- A rule an agent can break without a test failing is only prose (#40).
- ai-code-auditor's CLAUDE.md already had the same table (#40).
- A code-shape rule (a banned import or API) can go in argus-ci's suite-rules catalogue instead of a repo test (#40,
  citing smk762/argus-ci#16).
- CLAUDE.md was 12,970 bytes against argus-ci's 10,000-byte budget (#84).

## Considered options

1. **A table in which each rule names its check, and an unenforced rule gets a check rather than more prose.** Chosen
   in #40 and #45.
2. **A suite rule in argus-ci instead of a repo test** for some rules. Offered in #40, #41 and #43; the checks were
   written in this repo (#45, #46). Why is not recorded.
3. **Move the enforced rows out of CLAUDE.md into INVARIANTS.md.** Chosen later, in #84, as the same split as
   ai-code-auditor's and smk762/argus-mint#98.

## Decision

The sequence, as merged:

- **#45 (closes #40):** CLAUDE.md gets a "Must never happen" table; each row names the test, CI job or lint that
  catches it, or says **UNENFORCED** and links an issue. New `web/src/lib/rules.test.ts` reads the source rather than a
  list of names, so new code is covered: every poster in `api.ts` is gated, the token stays in the tab, no prompt
  field, no bare `{x.status}`, overlays only through `Modal.tsx`, explorer links. Three rows were left UNENFORCED: #41,
  #42, #43. Each new check was shown to fail when its rule is broken.
- **#46 (closes #41, #42, #43):** "the browser decides nothing" in `rules.test.ts`, `parity.test.ts` (which found the
  mock listing drafts oldest first) and `.github/workflows/branch-rule.yml`. After it, no row was UNENFORCED. #47 then
  named the `main` ruleset next to `branch-rule.yml`.
- **#84:** CLAUDE.md holds only what no check catches. The 25 rows whose checks exist move verbatim to INVARIANTS.md,
  in one `| Never | Enforced by |` table; a failing check names its row there (INVARIANTS.md intro). One row stays in
  CLAUDE.md "Must never happen (gaps)": anyone but the owner changing a card, which only argus-mint enforces. Rules 1-7
  keep their numbers because rows, `api.ts`, `ProjectEditors.tsx` and `rules.test.ts` cite them.

A new rule goes in as a check plus an INVARIANTS.md row, not as prose (INVARIANTS.md intro; CLAUDE.md "Must never
happen (gaps)").

## Consequences

- Good: breaking a listed rule fails a named test or CI job, and `rules.test.ts` covers new files without a list to
  update (#45).
- Good: writing the checks found real defects: five bare status renders (#45) and the mock's draft order (#46).
- Good: CLAUDE.md fell to 6,606 bytes, under the budget (#84).
- Bad: one rule, the owner-only edit, has no check in this repo (CLAUDE.md "Must never happen (gaps)").

## When to revisit

Not recorded.

## Sources

- smk762/argus-assay#40 (the issue: the table, the gaps, the trim).
- smk762/argus-assay#41, #42, #43 (the UNENFORCED follow-ups).
- smk762/argus-assay#45 (the table and `rules.test.ts`).
- smk762/argus-assay#46 (the last three checks).
- smk762/argus-assay#47 (the `main` ruleset in the table).
- smk762/argus-assay#84 (INVARIANTS.md; CLAUDE.md keeps the gaps).
- smk762/argus-ci#16 (cited in #40), smk762/argus-mint#98 (cited in #84).
- INVARIANTS.md; `CLAUDE.md` "Must never happen (gaps)"; `web/src/lib/rules.test.ts` header.
