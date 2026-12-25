---
status: proposed
date: 2026-11-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [prompts, catalogue, security]
---

# 0005. Pick template variables from lists, and send prompt text only from catalogue authoring

## Context and problem

argus-mint renders a card from an approved template. A draft or a sample request names the template and a value for
each of its variables; the prompt itself is in the template, which a moderator approves in the catalogue. If the
browser let anyone type a prompt or a variable value, text nobody reviewed would reach a model. From the first commit,
assay had no free-text prompt: every variable is a dropdown from the template's fixed list, and the card name and
display text go to argus-mint as data it never sends to a model (b5985c5, `CLAUDE.md` rule 3 and `spec.md` "New
draft").

Teaser projects changed that. A project's files (identities, scenes, lines, teaser links) hold prompt text, and the
moderator writes them in assay (#53). Rule 3 had to allow that one place without opening any other (#53, #54).

## Decision drivers

- No unreviewed text reaches a model: variables come from the template's list, and argus-mint refuses a value not on
  it (b5985c5; `INVARIANTS.md`, the prompt row).
- Teaser projects need prompt text written in the UI, by the moderator only (#53).
- argus-mint checks that text on save (SingGuard under the project's policy, the private spoiler list) and renders
  nothing from a file until it is approved (#53; `CLAUDE.md` rule 3).
- A prompt field added to the wire must not get a text box by accident (#67).

## Considered options

1. **Lists for drafts and samples; prompt text only from the moderator's catalogue authoring.** Chosen in #53 and
   carried out in #54 (7fcc4b8).
2. **No free text anywhere.** The rule before #54 (b5985c5). Replaced because teaser project files are prompt text
   (#53).

No other options are recorded.

## Decision

- Every template variable on a draft or a sample request is picked from the template's list. There is no prompt field
  on `CreateDraft` or `SampleRequest` (`CLAUDE.md` rule 3; `spec.md` "New draft").
- Only `web/src/components/ProjectEditors.tsx` has text fields for prompt text. It imports only `saveProjectFile` from
  `lib/api.ts`, which calls `requireCapability("author_catalogue")` before it posts `{ doc }` (7fcc4b8, #54).
- `rules.test.ts` "no free-text prompts outside catalogue authoring" holds this: a type guard fails tsc if the wire adds
  any one of `prompt`, `negative` or `negative_prompt` to a draft or sample request (#67); no `input` or `textarea`
  outside the authoring module names a variable, prompt or negative; the module imports only `saveProjectFile`; and no
  other client call names a prompt (`INVARIANTS.md`).
- `rules.test.ts` "gates every project write on author_catalogue, before it posts" and `api.test.ts` "teaser project
  writes are gated on author_catalogue" hold the gate (`INVARIANTS.md`).
- Adding a file to the test's `AUTHORING` list widens rule 3 and needs the same review as `CLAUDE.md` (the comment in
  `rules.test.ts`).

## Consequences

- Good: a draft or sample can only combine values someone approved in the template (b5985c5).
- Good: authored text reaches argus-mint by one call, which argus-mint checks and renders nothing from until approval
  (#54).
- Bad: the source checks match field names and tags, so a prompt field under another name would need argus-mint's
  refusal to catch it (`INVARIANTS.md`, the prompt row names argus-mint's check as the second guard).
- Bad: the hosted demo can't save project files, so authoring is seen there only as recorded (`spec.md` "Demo mode").

## When to revisit

Not recorded.

## Sources

- b5985c5 (first commit: rule 3 "No free-text prompts", `spec.md` "New draft").
- smk762/argus-assay#53 (teaser projects; rule 3 reworded), smk762/argus-assay#54 and 7fcc4b8 (the authoring module,
  the checks).
- smk762/argus-assay#67 (the type guard catches one prompt field).
- `CLAUDE.md` rule 3; `INVARIANTS.md` (the prompt and project-write rows); `spec.md` "What it does not do".
- `web/src/lib/rules.test.ts`, `web/src/components/ProjectEditors.tsx`, `web/src/lib/api.ts` `saveProjectFile`.
