---
status: proposed
date: 2026-11-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [card-editor, preview, review]
---

# 0006. The SVG preview is a preview; the PNG argus-mint bakes is what gets reviewed

## Context and problem

The owner customises a card in assay: a border tint, and per-slot text colour, effect (shadow, outline, glow) and
background. Signing the edit sends it to argus-mint, which bakes the PNG (bd011de). The owner needs to see the edit
before signing, but the browser draws with SVG and argus-mint with Pillow, so the two can never match pixel for pixel
(#3, #9). Something had to say which image counts, and how close the preview must be.

## Decision drivers

- Only the owner changes a card, and the moderator approves or rejects what argus-mint bakes (bd011de; `CLAUDE.md`
  rule 6).
- The preview places text from argus-mint's `/layout` in the frame's fonts and runs the overlay through the same tint
  matrix as argus-mint, pinned by a parity test (bd011de).
- Small differences are acceptable; a different line break or the wrong font is a preview bug (#3).

## Considered options

1. **A live SVG preview that shares argus-mint's maths, with the baked PNG as the reviewed image.** Chosen in bd011de.

No other options are recorded.

## Decision

- The card editor's SVG preview is a preview only. The PNG argus-mint bakes from the signed edit is what the moderator
  and owner review (`CLAUDE.md` rule 6; `spec.md`, the card editor).
- `lib/style.tintMatrix` must equal `argus_mint.frames.tint_matrix` number for number. `web/src/lib/style.test.ts` "is
  the same matrix, number for number" pins values taken from argus-mint's function (bd011de; `INVARIANTS.md`).
  `svgMatrix` turns it into an sRGB `feColorMatrix` (`web/src/lib/style.ts`).
- The preview was checked against real bakes in headless Chromium on `card-green` (#9): line breaks, fonts, tint (within
  0.3 of a level), shadow, outline and background boxes match. The glow and text advance were fixed to match Pillow.
  Cinzel lines stay 0.8% wider and about 1 px lower than the bake, not fixed (#9).
- Frame effects (lens, scanlines, noise, colour fringing, vignette) aren't drawn. When `GET /frames` reports any, the
  preview says "effects not previewed: the baked PNG is what's reviewed" (#56; `web/src/lib/frameEffects.ts`).

## Consequences

- Good: the owner sees an edit before signing it, without a bake per change (bd011de).
- Good: a change to argus-mint's tint maths fails `style.test.ts` until the numbers are copied over (bd011de).
- Bad: only the tint is pinned by a test; layout, glow and outline were matched by eye once, on one frame and one
  browser (#9; #3 closing comment).
- Bad: a frame with effects looks different in the preview, by design (#56).

## When to revisit

A large preview mismatch (a different line break or the wrong font) on a frame other than `card-green` or a browser
other than Chromium gets its own issue (#3 closing comment).

## Sources

- bd011de (the editor, the SVG preview, the tint parity test, `CLAUDE.md` rule 6).
- smk762/argus-assay#3 (visual QA issue and its closing comment), smk762/argus-assay#9 (checked against real bakes).
- smk762/argus-assay#56 (the effects notice).
- `CLAUDE.md` rule 6; `INVARIANTS.md` (the tint row); `spec.md`, the card editor's Preview.
- `web/src/lib/style.ts`, `web/src/lib/style.test.ts`, `web/src/lib/frameEffects.ts`.
