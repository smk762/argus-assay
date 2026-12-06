---
status: proposed
date: 2026-11-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [auth, token, privacy]
---

# 0003. Keep the moderator token in the tab

## Context and problem

The moderator approves or rejects drafts and catalogue files, publishes, and starts jobs, and argus-mint checks a
moderator token for each of these writes (`spec.md`, from b5985c5; `README.md` "Running it": the token is
`ARGUS_MINT_MODERATOR_TOKEN`). Assay has to hold that token to send it. If it sat in the bundle, in localStorage or in a
URL, it would outlive the tab or end up in places others can read, such as a shared build or a link.

The rule was in the first commit but had no check until the must-never table (#40, "UNENFORCED").

## Decision drivers

- "No storing the moderator token beyond the tab (sessionStorage)" (`spec.md` "What it does not do", from b5985c5).
- Argus-mint checks the token; the browser only carries it (`lib/token.ts` header, from b5985c5).
- The check was one of the two cheap gaps to close first (#40).

## Considered options

1. **Type the token into a dialog and keep it in sessionStorage for the tab.** Chosen in b5985c5.
2. **Other options.** Not recorded.

## Decision

- The moderator types the token into the settings dialog (the key icon). `lib/token.ts` keeps it in sessionStorage
  under one key, and never in the bundle, localStorage or a URL (`CLAUDE.md` rule 4, from b5985c5).
- When sessionStorage is off (some private modes), the token is kept in memory for the life of the page instead, so
  writes don't go out without it. It still never goes to localStorage (d15c866, #51).
- Only `lib/api.ts`, `components/MintProvider.tsx` and `components/TokenDialog.tsx` read it, and `api.ts` sends it only
  as an `Authorization: Bearer` header (#45).
- `rules.test.ts` "the moderator token stays in the tab (rule 4)" checks that it goes to sessionStorage and not
  localStorage, that no source has `?token=`, and that no `NEXT_PUBLIC_*TOKEN/SECRET/KEY` variable or `next.config.ts`
  setting could put it in the bundle (#45).
- The hosted demo has no token at all (`spec.md` "Demo mode").

## Consequences

- Good: the token goes when the tab closes, and isn't in a build, a link or long-lived storage (#45).
- Bad: the moderator types the token again in each new tab. Not recorded as a concern in the sources.

## When to revisit

Not recorded.

## Sources

- b5985c5 (first commit: `web/src/lib/token.ts`, `CLAUDE.md` rule 4, `spec.md` "What it does not do").
- smk762/argus-assay#40, smk762/argus-assay#45 (the gap and its check).
- d15c866, smk762/argus-assay#51 (the in-memory fallback when sessionStorage is off).
- `CLAUDE.md` "Rules" 4; `INVARIANTS.md` (the token row); `README.md` "Running it"; `web/src/lib/rules.test.ts`.
