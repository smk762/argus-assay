# CLAUDE.md — argus-assay

The review UI for argus-mint. This file holds only what no check catches. Rules a check enforces are in
[INVARIANTS.md](INVARIANTS.md): a failing test there names its row. How a module works is in its header comment or
docstring. Human-facing usage is in [README.md](README.md); the page spec is in [spec.md](spec.md).

## Rules

1. **The browser decides nothing.** A draft's status and `awaiting`, a catalogue file's status, and what the server allows (`/health.capabilities`) all come from argus-mint. Don't derive a status, and don't skip a review step in the UI.
2. **Writes are gated in the client** (`lib/api.ts`). Every write calls `requireCapability(...)` against the memoised `/health` before fetching, and throws `CapabilityRefused`. Components also disable controls up front, but the client is the guarantee.
3. **Only catalogue authoring sends prompt text.** It is moderator-only, checked by argus-mint on save (SingGuard under the project's policy, the private spoiler list), and nothing renders from it until approved. Template variables are still dropdowns, and drafts still pick from lists. The card name and display text go to argus-mint as data; it never sends them to a model.
4. **The moderator token stays in the tab** (`lib/token.ts`, sessionStorage). Never put it in the bundle, localStorage or a URL.
5. **The owner proves it with their wallet.** Assay relays argus-mint's EIP-4361 challenge to `personal_sign` (`lib/wallet.ts`) and posts the signature back. argus-mint checks it; the browser doesn't.
6. **Only the owner changes a card** (text and style, via a signed edit). The moderator approves or rejects. The SVG preview is a preview: the PNG argus-mint bakes is what gets reviewed. Keep `lib/style.tintMatrix` equal to `argus_mint.frames.tint_matrix` (style.test.ts pins the numbers).
7. **Show the record.** Attempts (render and bio), reviews with their notes, and hashes are all shown. A status always has a mark and a word as well as a colour.

## Must never happen (gaps)

Each rule with a check is in [INVARIANTS.md](INVARIANTS.md). No check in this repo catches these; a gap gets a check,
not more prose.

| Must never happen | Enforced by |
|---|---|
| Anyone but the owner changes a card (rule 6) | argus-mint: it refuses an edit not signed by the draft's owner |

## Argus suite
<!-- argus-suite: keep this block; argus-ci checks for it -->
This repo is part of the Argus suite. The suite map below lists every sibling and what it owns; check it before
building something a sibling may already do. **On every release, update this repo's row and capabilities in
argus-cortex's SUITE.md** (a PR to argus-cortex in the same release).

@../argus-core/SUITE.md

Not checked out? Read https://github.com/smk762/argus-cortex/blob/main/SUITE.md

## Conventions

- **Same stack as safelight:** Next 16, React 19, Tailwind 4, vitest. Tokens and `ui.tsx` primitives are copied from safelight so the suite looks alike.
- **Tests cover `src/lib`** (node environment), including the source checks in `rules.test.ts`. `web/vendor/dh/` is vendored unedited: re-sync it, never edit it (Enforced by: CI `dh-shared` (`sync-shared.mjs --check`)).
- **Wire bumps:**
  1. Change the pin in `web/schema/pins.json`, then run `npm run wire:pull` and fix what typecheck reports.
  2. Run `make docs-pull` (argus-mint's docs at that commit into `web/docs/mint/`, with a sha256 each) and set `mint.version` to the package version at that commit.
  3. Re-record `fixture/` at that commit (`scripts/record_demo.py`, docs/demo-recording.md). `make fixture` instead copies argus-mint's stand-in API fixture, which replaces the recorded demo.
  4. The pin is argus-mint's `dev` HEAD, by full commit sha (the `tag` field takes a sha), not a release tag: wire types, imported docs and the recorded demo data all track the tip of `dev` together (argus-studio#169's sync rule, as argus-sightline does). Bump them together in one PR: `web/src/lib/sync.test.ts` fails `make check` when the fixture's recorded version (`health.json`, each draft's `made_with`) isn't the pin's `version`, or a doc no longer matches its hash. A re-record from the cache (`scripts/record_demo.py --no-render`, docs/demo-recording.md) needs no GPU; new renders still need the maintainer's approval first.
- **Web platform:** the [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance) skill is the reference for HTML/CSS/client JS (install it locally as a Claude Code plugin, or `npx modern-web-guidance@latest install`; its files aren't committed). House exceptions:
  - **Overlays are `components/Modal.tsx`** (a native `<dialog>`; its docstring says why).
  - **The CSP is nonce-based** (`src/proxy.live.ts`; the static demo's is hash-based, `web/scripts/csp.mjs`), so every page renders dynamically. An inline `<script>` needs the layout's `nonce`; anything else is refused.
  - **Theme is the Dragonhound family's** `public/dh-theme.js` (a copy of `vendor/dh/dh-theme.js`): `data-theme` on `<html>` from the shared `dh-theme` cookie, set before first paint. Colours come from `vendor/dh/dh-tokens.css`, mapped onto the page's names in `globals.css`.
  - **Images:** the page's main image gets `fetchPriority="high"` and is never lazy; grids lazy-load all but the first.
- **Ports:** argus-mint is on 8108 (the mock too), assay on 3108.
- **Static demo** (`make pages`): `lib/demoMint.ts` mirrors `scripts/mock_mint.mjs` in the browser; change both together. A new address in the fixture goes on `make_tape.mjs`'s allowlist with its reason. Its CSP requires Trusted Types, so a page that sets `innerHTML` (`/docs`) is reached by a full page load (`<a>`), never a client navigation.

## Branches

`dev` is the default branch and the base for every PR. Cut feature branches from `origin/dev` and bring them up to date by merging `origin/dev`, never `main`. Never push work to `main` or open a PR against it, except the release PR from `dev`: `main` must never be ahead of `dev`, with one exception. A release fast-forwards `main` to a `dev` commit that passed CI (`git push origin origin/dev:main`), then tags it. `main` is protected here (the ruleset above), so the release is a PR from `dev` into `main`, and merging it leaves a merge commit on `main` alone. That merge commit is the one exception to the rule: it leaves `main` one commit ahead of `dev` with an identical tree. Leave it there and don't merge `main` back into `dev`. Anything else on `main` that `dev` lacks is a mistake (`git diff origin/dev origin/main` must be empty). Once `main` carries such a commit it can't be fast-forwarded, so later releases are PRs too.
