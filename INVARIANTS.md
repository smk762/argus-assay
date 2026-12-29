# Invariants

What must never happen in argus-assay, and the check that catches it. A failing check names its row here. Most are
source checks in `web/src/lib/rules.test.ts`. CLAUDE.md keeps only what no check catches; its "Must never happen (gaps)"
lists the rules with no check here yet. A new rule goes in as a check plus a row here, not as prose.

| Never | Enforced by |
|---|---|
| The browser works out a status or `awaiting`, checks a signature, or skips a review step (rules 1, 5) | `rules.test.ts` "the browser decides nothing" (no status or `awaiting` set or built, no review tallied, no signature library or check, each review panel behind `moderatorCanReview`/`ownerCanReview`/`status`) |
| A write (the moderator's or the owner's) reaches argus-mint before `requireCapability` (rule 2) | `rules.test.ts` "every write is gated…" (finds every poster in `api.ts`); `api.test.ts` "writes are gated on /health…" (behaviour) |
| A template variable typed rather than picked, or prompt text sent anywhere but catalogue authoring (rule 3) | `rules.test.ts` "no free-text prompts outside catalogue authoring" (no prompt field on a draft or sample request, via tsc; no text field names a variable, prompt or negative outside `components/ProjectEditors.tsx`; that module imports only `saveProjectFile`, and no other client call names a prompt); argus-mint refuses a value not on the template's list |
| A project write (a file saved, approved or retired) reaching argus-mint before `requireCapability('author_catalogue')` (rules 2, 3) | `rules.test.ts` "gates every project write on author_catalogue, before it posts"; `api.test.ts` "teaser project writes are gated on author_catalogue" |
| A teaser-layer write (a background job or review, a teaser draft, a training step, the identity check) reaching argus-mint before its own capability (`backgrounds`, `teasers`, `identity_training`, `identity_check` + `moderate`) (rule 2) | `rules.test.ts` "gates each teaser-layer write on its own capability" (fails on a new writer under a project until it is listed); `api.test.ts` "a teaser's layers are gated on their own capabilities" |
| A training step started other than the one argus-mint names as `next`, or two at once (rule 1) | `rules.test.ts` "runs only the training step argus-mint names as next"; argus-mint refuses (409) a step whose predecessor isn't done or while one runs |
| The tracker working out a stage, a count or readiness (rule 1) | `rules.test.ts` "works out nothing on the tracker" (no filter, tally or test across drafts; each stage from `stages[key]`) |
| The identity check offered again outside a pending teaser (rule 1) | `rules.test.ts` "offers the identity check again only for a pending teaser"; argus-mint refuses (409) otherwise |
| The person a consented reference names shown on a page | `rules.test.ts` "never shows the person a consented reference names" (no `.subject` read in any `.tsx` but the authoring module) |
| A spoiler term on the page, in the tape or the fixture (argus-mint sends hold numbers only) | `rules.test.ts` "spoiler terms never appear" (no spoiler field read but `spoiler_rules`, each shown through `spoilerText`); `make_tape.mjs` `checkSpoilers`, `static.test.ts` "carries a spoiler hold as a rule number only" |
| The moderator token in localStorage, the bundle or a URL (rule 4) | `rules.test.ts` "the moderator token stays in the tab" |
| The SVG preview's tint drifts from argus-mint's bake (rule 6) | `style.test.ts` "is the same matrix, number for number" |
| A status shown without its mark and word (rule 7) | `rules.test.ts` "a status has a mark and a word" (no bare `{x.status}` in any `.tsx`) |
| A status badge on a page without its mark and word, or a queue row without a badge (rule 7) | `bombadil/spec.ts` `statusBadgesHaveMarkAndWord` (CI `bombadil`, on the static demo) |
| The moderator's or the owner's Approve or Reject enabled on a draft that isn't pending, or that no longer awaits them (rule 1) | `bombadil/spec.ts` `moderatorReviewsOnlyWhenAwaited`, `ownerReviewsOnlyWhenAwaited` |
| Publish enabled on a draft that isn't approved, or where `/health` has no publish capability | `bombadil/spec.ts` `publishOnlyWhenApprovedAndAble` (the demo's tape has the capability, so the run checks the status half) |
| A catalogue file offered any step but its next: Approve on a draft, Retire on an approved file | `bombadil/spec.ts` `catalogueOffersOnlyTheValidStep` |
| The moderator token in the URL, a link, the page's text, a cookie or localStorage while the page runs (rule 4) | `bombadil/spec.ts` `moderatorTokenStaysInTheTab` (a token planted in sessionStorage; the demo calls no argus-mint, so this covers what the demo's pages do with it, not the live build's requests: those are `rules.test.ts`'s) |
| A published draft with an enabled field, Customise or Bake | `bombadil/spec.ts` `publishedDraftIsReadOnly` |
| The selected queue filter's count differing from the rows shown | `bombadil/spec.ts` `queueCountMatchesRows` |
| A static demo page throwing, logging an error or answering 4xx/5xx as it is used | `bombadil/spec.ts` (Bombadil's default properties) |
| A docs page left by a client navigation (Back would render its article on the client, which the demo's Trusted Types refuse) | `Shell.test.tsx` "leaves a docs page by full page loads" |
| An overlay other than `components/Modal.tsx` | `rules.test.ts` "overlays are components/Modal.tsx" |
| An edit to `web/vendor/dh/` | CI `dh-shared` (`sync-shared.mjs --check`) |
| The hosted demo calls argus-mint | `check-static.mjs` (CI `pages`; argus-mint's address in no page but `/docs` prose); `static.test.ts` "reads only the tape" |
| The hosted demo asks a wallet for anything | `wallet.test.ts` "never asks a wallet, even one the page has injected" |
| An explorer link to anything but the Card contract (a wallet's page lists its holdings) | `rules.test.ts` "explorer links name only the Card contract" |
| An address not on `make_tape.mjs`'s allowlist, or a secret, in the tape | `static.test.ts` "refuses an address that isn't on the allowlist, and secrets by name" |
| `demoMint.ts` and `mock_mint.mjs` answering differently | `parity.test.ts` (runs the mock, asks both the same requests: every list, draft and sample job, 404s, a review, catalogue decisions, every project's backgrounds, tracker, training views and `/posts/ready`; `PARITY_FIXTURE` runs it over a dry run's recording) |
| A static demo page without its CSP | `check-static.mjs` (CI `pages`) |
| A static demo page without exactly one `<h1>` (its HTML is the loading render, so a heading drawn only from loaded data is missing) | `check-static.mjs` (CI `pages`); `components/bits.tsx` `PageLoading` |
| Wire types, imported docs or the demo fixture out of step with the pin | `wire:check` (CI `web`); `sync.test.ts`; `mint-drift.yml` flags argus-mint `dev` moving past the pin |
| An imported doc carrying a private IP, a home or server path, an email, an ssh login (`user@host`) or a private denylist term | `docsPull.test.ts`; `docs-pull.mjs` using `@dragonhound/argus-cortex/opsec` (at import, and in CI `web` via `npm run docs:check` with `OPSEC_DENYLIST`; the hashes in `sync.test.ts` hold the files) |
| An imported doc running markup or loading anything from elsewhere | `mintDocs.test.ts` "drops raw HTML and unsafe links…", "loads no image" |
| Work pushed to `main`, or `main` ahead of `dev` (Branches) | GitHub ruleset "main: releases from dev only" (a PR is required and must pass `main-follows-dev`; no force push or deletion; no bypass); CI `branch-rule.yml` (a PR into `main` only from `dev`; `main` moves only to a `dev` commit or a release merge with its tree) |
| The image fails to build, runs as root, or doesn't serve `/` (its build stage copies `web/` alone; `next build` type-checks via `web/tsconfig.build.json`, without the tests) | CI `docker` (builds the Dockerfile, checks `id -u` is 1000 and `GET /` is 200) |
| A workflow running a third-party action from a moving tag (argus-ci's own stay on `@v1`, argus-cortex ADR-0006) | `workflows.test.ts` "pin every third-party action to a commit sha" |
| A build with `ASSAY_MINT_PROXY` whose bundle calls argus-mint anywhere but `/mint` | `next.config.ts` stops `next build`; `nextConfig.test.ts` "refuses the proxy unless the browser is pointed at /mint" |
