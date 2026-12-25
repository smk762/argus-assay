---
status: proposed
date: 2026-11-12
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [ui, accessibility, security, csp]
---

# 0009. Follow Modern Web Guidance, with native dialog overlays and a nonce CSP live and a hash CSP static

## Context and problem

The token dialog and the library's portrait viewer were hand-rolled `role="dialog" aria-modal` overlays with no Escape
handling or focus containment. Card, sample and catalogue art was all `<img loading="lazy">`, including the image above
the fold. `app/layout.tsx` inlined the theme boot script and the page had no Content Security Policy, although Assay is
a moderator review surface (#12).

Modern Web Guidance 1.0 had just shipped as an agent skill with a static modernization pass, and most frontend work
here is agent-assisted (#12). The hosted demo, added later, is static files with no server to mint a nonce (#28).

## Decision drivers

- An injected script must not run on a page that holds the moderator token (#12; `proxy.live.ts` docstring).
- argus-mint's origin is configurable and images arrive as `blob:` URLs, so a policy can't pin them (#14, "Skipped").
- The static host can serve no per-request nonce, so its policy is fixed at build time (#28; `web/scripts/csp.mjs`
  header).
- Cloudflare adds a Web Analytics beacon to every page of the hosted demo at the edge (#62).

## Considered options

1. **Modern Web Guidance as the reference, with house exceptions: one native `<dialog>` component, a nonce CSP live, a
   hash CSP with Trusted Types static.** Chosen: #14 (live), #28 (static).
2. **Commit the skill's files so every contributor gets them.** Not chosen: it installs as a Claude Code plugin or
   with `npx` (#14, "Skipped"). No other reason is recorded.
3. **The guide's `<meta>`-driven `:has()` theme selectors.** Not chosen: the theme stays on `data-theme`, shared with
   safelight (#14, "Skipped").

Other options for overlays or the CSP: Not recorded.

## Decision

- Modern Web Guidance is the reference for HTML, CSS and client JS; its files are not committed (#14; `CLAUDE.md`
  "Conventions", "Web platform"). Its modernization pass reported no findings in #14.
- **Overlays:** every overlay is `components/Modal.tsx`, a native `<dialog>` opened with `showModal()`. The browser
  gives the top layer, an inert page, focus containment, Esc and focus return, so there is no `role="dialog"`,
  `aria-modal` or focus trap. `lightDismiss` sets `closedby="any"`, with a pointer fallback where that is missing
  (#14; `Modal.tsx` docstring). `rules.test.ts` "overlays are components/Modal.tsx" fails on any other `<dialog>`,
  `role="dialog"`, `aria-modal` or `.showModal(` (#45; INVARIANTS.md).
- **Live CSP:** `src/proxy.live.ts` sets a per-request nonce, `script-src 'nonce-…' 'strict-dynamic'
  'report-sample'` (`'unsafe-eval'` in dev only), plus `object-src`, `base-uri`, `form-action` and `frame-ancestors`.
  Images, styles and connections are left to the defaults. Every page renders dynamically as a result, and an inline
  `<script>` needs the layout's `nonce` (#14; `CLAUDE.md` "Web platform"). The file was `proxy.ts` in #14 and became
  `proxy.live.ts`, seen only by the live build's `pageExtensions`, in #28.
- **Static CSP:** `web/scripts/csp.mjs` gives each exported page a `<meta>` policy listing the sha256 of its inline
  scripts, `'self'` for everything else, and `require-trusted-types-for 'script'` with a `default` policy that accepts
  only same-origin `_next/static` script URLs (#28; `csp.mjs` header). `https://static.cloudflareinsights.com` was added
  to `script-src` for the beacon (#62). `check-static.mjs` fails a page without the `<meta>` (INVARIANTS.md). Because of
  Trusted Types, `/docs` (which sets `innerHTML`) is reached by a full page load, never a client navigation (#38, #45;
  `CLAUDE.md` "Static demo").
- **Images:** the page's main image gets `fetchPriority="high"` and is never lazy; grids give the first image high
  priority and lazy-load the rest (#14; `CLAUDE.md` "Web platform").

## Consequences

- Good: the browser, not hand-written code, handles focus and Escape in every overlay (#14).
- Good: a script neither policy names is refused, in either build (#14, #28).
- Bad: reading the nonce makes every live page dynamic (#14).
- Bad: the live build has no Trusted Types; #14 left it as a follow-up, unverified against React/Next internals. No
  issue is linked.
- Bad: the static policy names one third-party origin, the beacon (#62).
- Bad: `csp.mjs`'s main-module check once missed a symlinked path and exited 0 with no CSP on any page; it now compares
  real paths, pinned by `csp.test.ts` (#83).

## When to revisit

Not recorded.

## Sources

- smk762/argus-assay#12 (the issue: adopt Modern Web Guidance; the dialogs, images and CSP it named).
- smk762/argus-assay#14 (`Modal.tsx`, image priority, the nonce CSP; what was skipped and why).
- smk762/argus-assay#28 (the static demo's hash CSP and Trusted Types; `proxy.live.ts`).
- smk762/argus-assay#38 (`/docs` by full page load under Trusted Types).
- smk762/argus-assay#45 (the overlay source check).
- smk762/argus-assay#62 (Cloudflare Web Analytics in the static `script-src`).
- smk762/argus-assay#83 (the CSP step's main-module check).
- `CLAUDE.md` "Conventions" ("Web platform", "Static demo"); INVARIANTS.md (overlay and static CSP rows).
