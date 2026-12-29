# Changelog

All notable changes to argus-assay. Versions follow [Semantic Versioning](https://semver.org/); before 1.0 a minor
bump may break things.

## [Unreleased]

### Changed

- Works with an argus-mint on wire 2.x as well as 1.x. In 2.0 a moderator's review must name the image it is about,
  which assay already does.

### Fixed

- A project's page renders when argus-mint keeps back a consented reference's file, hash and release (what a reader
  without the moderator token gets), and says so. It crashed on the missing hash.
- The opsec gate over argus-mint's imported docs refuses an ssh login (`user@host`) again. The rule was off for every
  file because of one placeholder in `docs/cli.md`; now only that placeholder passes.

## [0.5.0] - 2026-12-25

### Added

- A `v*` tag creates the GitHub Release from that version's section of this file.

### Changed

- An identity's training record is loaded with the moderator token, and shown only once one is set. argus-mint is
  about to require it: the record's captions and errors can describe a real person. If argus-mint refuses the token,
  the record is taken off the page.

## [0.4.0] - 2026-12-21

### Breaking changes

Only self-hosted and local runs are affected.

- **assay listens on loopback by default.** `docker compose` publishes it on `127.0.0.1`, and `npm start` and
  `make dev` bind `127.0.0.1`. To serve a LAN, set `WEB_HOST=0.0.0.0` (compose), `ASSAY_BIND=0.0.0.0`
  (`npm start`) or `DEV_HOST=0.0.0.0` (`make dev`).
- **The mock is no longer on by default.** `.env.example` now leaves `COMPOSE_PROFILES` empty. Use
  `docker compose --profile mock up` or set `COMPOSE_PROFILES=mock`. An existing `.env` keeps its value.
- **The mock takes writes only as JSON from assay's own origins**, and listens on loopback. A script or `curl` must
  send `-H "Origin: http://localhost:3108"`; add other origins with `MOCK_ORIGINS`.
- **A build with `ASSAY_MINT_PROXY` set now needs `NEXT_PUBLIC_MINT_URL=/mint`**, and stops otherwise: the browser
  would bypass the proxy.
- **The Docker image runs as the unprivileged `node` user**, not root. Check the ownership of anything you mount
  into it.

### Added

- Teaser project poses (argus-mint wire 1.19): pose files are listed and reviewed, and a teaser's pose can be seen
  and picked.
- A project's own frames (frame ids with `/`), with their status and catalogue pages. The card preview says when a
  frame's effects are not previewed (wire 1.16 and 1.17).
- Hosted demo: deploys through the suite's Pages workflow. A `v*` tag is production, once CI has passed on the
  commit, and every `dev` commit that passes CI is staging.
- Hosted demo: `robots.txt`, `sitemap.xml`, Open Graph and Twitter card tags, IndexNow submission, and the
  Cloudflare Web Analytics script allowed by the CSP.

### Changed

- The argus-mint pin is `0ea42b2` (0.3.2.dev102, wire 1.19), and the demo recording is re-made at it.
- The `/mint` proxy waits up to 10 minutes for argus-mint instead of 30 seconds, so a slow draft no longer returns
  a 500 after it was made.

### Fixed

- A project file is approved only while its content is what the reviewer was shown.
- `/health` capabilities are read again before a write.
- A published draft no longer keeps its card editor open.
- Project editors wait for the backgrounds to load, so a scene or teaser can't be saved against an empty list.
- A cleared number field no longer becomes zero.
- Prev and Next start each draft and sample job fresh.
- A new draft's asset key keeps letters in every script.
- A wallet's refusal shows its own message, not `[object Object]`.
- Links to projects whose id has a space, `#`, `%` or `/` work.
- Every exported page has an `h1` while it loads.
- `docker build` no longer fails on test files.

### Security

- The demo tape is refused if an image or font carries metadata beyond a short allowlist, if a key-like or 32-byte
  value sits outside a hash's field, or if a file can't be inspected.
- A frame font path with an empty, `.` or `..` segment is refused.
- Vulnerable web dependencies are patched, and third-party GitHub Actions are pinned by commit.

## [0.3.0] - 2026-11-19

argus-assay v0.3.0 builds against argus-mint **0.2.3.dev38** (`dev` commit `cb910c6`, wire 1.15).

### Added

- Teaser projects: `/projects` and `/projects/{id}` list each file with its status, hash, content and SingGuard
  record. Structured editors save drafts, and files are approved or retired. Authoring needs argus-mint's
  `author_catalogue` capability.
- A teaser's layers: backgrounds per scene, `/projects/{id}/tracker`, LoRA training on each embodied identity, and
  teaser drafts with the files they were made from.
- Hosted demo re-recorded at argus-mint `cb910c6`, with teaser drafts, backgrounds, the tracker and a training view.

### Changed

- Rules enforced in CI: the must-never table in CLAUDE.md names what catches each row, and argus-ci's suite rules
  run on every PR.
- Dragonhound shared layer 1.2.8.

### Fixed

- Background and training progress keeps refreshing after a failed request.
- Switching an identity's presence clears fields argus-mint would refuse.
- A pending evaluation reads "Waiting for ratings", not "Doesn't pass".
- A post's link is shown only for http(s) URLs.

## [0.2.0] - 2026-11-16

argus-assay v0.2.0 builds against argus-mint **0.2.2** (`dev` commit `aba0d2f`, wire 1.9).

### Added

- argus-mint's docs in Assay: `/docs` shows the docs at the pinned commit, and help links go to the matching section.
- Each draft says which argus-mint version rendered it.
- The catalogue shows argus-mint's check of a template against darkroom's checkpoints and workflows.
- The pickers and the catalogue show each checkpoint's own sampling settings.
- A static build replays recorded argus-mint data in the browser, with no argus-mint, wallet or GPU.
- The official Argus favicons, and the Dragonhound shared layer 1.2.5.

### Changed

- **Breaking:** the pin is argus-mint's `dev` commit, not a release. The wire types, the imported docs and the demo
  data move together, and `make check` fails if they disagree.

### Fixed

- The static demo's `/docs` links work, and its template pages no longer show an error.
- The arrow keys no longer leave a card mid-edit.
- A published card links the contract its voucher was signed for.
- A status in the queue lightbox has its mark.

## [0.1.0] - 2026-11-14

First release of argus-assay, the review UI for argus-mint. It builds against argus-mint **v0.2.0**.

### Added

- Review queue and drafts: the moderator approves or rejects with the token, and the owner approves or rejects by
  signing argus-mint's EIP-4361 challenge. Publishing is possible once both have approved.
- Owner customisation: the owner edits the card text and restyles the card. A live SVG preview uses argus-mint's
  layout and tint maths, and one signature bakes the result.
- New draft: render now, or pick a pre-rendered portrait from the library. Every variable is a dropdown.
- Library comparison grid, and a catalogue of templates, frames and bio templates.
- Demo mode: `make mock` serves argus-mint's recorded fixture, so the full flow runs with no GPU, darkroom, IPFS
  or wallet.
- Native `<dialog>` modals, a nonce-based CSP, and image fetch priority.
