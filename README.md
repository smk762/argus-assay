# Argus Assay

The review UI for [argus-mint](https://github.com/smk762/argus-mint), the way [Safelight](https://github.com/smk762/argus-safelight) is for argus-darkroom and [Cull](https://github.com/smk762/argus-cull) is for argus-curator.

argus-mint turns game art into provenance tokens, and nothing leaves it unreviewed:
- **Cards.** Every card image is approved by the moderator **and** the card's owner before it is pinned or signed. argus-mint may approve for the moderator automatically when its platform checks pass; a held draft waits for a person.
- **Catalogue.** Every template, frame and bio template is approved before a card can use it.

Assay is where people do that reviewing. **The server is the product:** assay shows what argus-mint recorded and decides nothing itself.

![The owner customising a card: a live preview beside the text fields, the colour wheel and the effect controls](docs/images/editor.png)

| The review queue | A draft, approved by the moderator and the owner |
|---|---|
| ![The review queue, with an approved, a rejected and a pending card](docs/images/queue.png) | ![A draft with its reviews, the owner's edit and its bio](docs/images/draft-reviews.png) |

## What it shows

- **Review queue.** Drafts waiting for the moderator, and every other status.
- **A draft.**
  - **The image:** the card image under review, its unframed render, and the bio with every attempt the model made.
  - **Moderator:** approve or reject with the moderator token. That's all a moderator does.
  - **Auto-moderation:** when argus-mint's platform checks pass, it records the moderator's approval itself. The draft says so, and the review is tagged `auto`. When the checks hold a draft, it says why and waits for a person.
  - **Owner:** approve or reject by signing argus-mint's challenge with the card's wallet.
  - **Publish:** pin and sign once both have approved.
  - **Customise (the owner):**
    - Change the name, bio and display text.
    - Restyle the card: tint the border, and give each text slot a colour, an effect (shadow, outline or glow) and a background, all with a colour wheel. Any colours: black on black is allowed. A frame marked `style_locked` keeps its look: only the text can change.
    - A live SVG preview uses argus-mint's own text layout, fonts and tint maths.
    - One wallet signature bakes the result, which both reviewers then approve again.
- **New draft.** From approved files only, every variable from its fixed list, no free-text prompt.
  - **Render now:** a new image, on the template's default checkpoint or one of its reviewed alternatives, with any of the template's reviewed LoRAs.
  - **From the library:** a pre-rendered portrait, where the server has a library. No GPU needed.
- **Library.** The pre-rendered portraits as a comparison: one row per variable combination, one column per checkpoint (grouped by family), the same seed across.

  ![The library: one row per variable combination, one column per checkpoint, grouped into SDXL and Flux](docs/images/library.png)

- **Catalogue.** Templates, frames and bio templates, with hashes and status.
  - Render sample cards from drafts.
  - See a frame's art window and text slots drawn on it, and preview it on any art.
  - Approve, or retire, with the decision written into the file.

  ![A frame in the catalogue, with its art window and text slots drawn on the overlay](docs/images/frame-slots.png)

- **Samples.** Sample jobs as they render; never pinned, signed or minted.
- **Teaser projects.** The reviewed files behind image + quote teasers: the project, identities, scenes, lines and teaser links.
  - Each file with its status, hash and content, and argus-mint's checks: problems, spoiler holds (by rule number only) and SingGuard's verdicts.
  - The moderator writes draft files in structured editors (the one place prompt text is typed; argus-mint checks every save) and approves or retires them.
  - **Backgrounds**, per scene: start the job that renders them, then approve or reject each image.
  - **LoRA training** on each embodied identity (shown once the moderator token is set): every step's status and runs, with the sibling services' ids, and one button that runs the step argus-mint says is next.
  - **The tracker** (`/projects/{id}/tracker`): one row per teaser, with argus-mint's stages (quote final, concept chosen, image made, posted, minted), its background and its drafts. The moderator makes a teaser draft from it.
  - **A teaser draft** is reviewed like a card. Its page shows the files it was made from, by hash; the inpainting request; argus-proof's identity check; its posts; and minting, which is optional.

The full spec is in [spec.md](spec.md).

## Running it

What this UI needs live, what its mock or recording stands in for, and the no-GPU command are in [What to run for which UI](https://docs.dragonhound.dev/setup/which-services/#assay). Each external service it depends on has a setup page under the suite's [Setup and services](https://docs.dragonhound.dev/setup/).

```bash
make install
make mock      # a stand-in argus-mint on 127.0.0.1:8108, from the recorded fixture (no GPU, darkroom, IPFS or wallet;
               # it checks no token, so MOCK_HOST and MOCK_ORIGINS widen it only on purpose; a write is taken only as
               # JSON from one of MOCK_ORIGINS, so a script or curl sends -H "Origin: http://localhost:3108")
make dev       # assay on http://localhost:3108
```

Against a real server, start argus-mint (`argus-mint serve`, or `make serve-up` in argus-mint) and point assay at it with `NEXT_PUBLIC_MINT_URL`. It defaults to `http://localhost:8108` and is fixed at build time; an empty value means same origin (a reverse proxy in front of both).

argus-mint must list assay's origin in `ARGUS_MINT_CORS_ORIGINS`; `http://localhost:3108` is in its defaults. Owner review needs `ARGUS_MINT_SIWE_DOMAIN` set to assay's host, e.g. `localhost:3108`. The moderator enters the token (`ARGUS_MINT_MODERATOR_TOKEN`) behind the key icon. It is kept for that browser tab only.

**From another machine on the LAN.** Proxy argus-mint through assay so only one port is open. Build with `NEXT_PUBLIC_MINT_URL=/mint` and `ASSAY_MINT_PROXY=http://127.0.0.1:8108`; both are build-time settings. Then serve on all interfaces:

```bash
cd web && NEXT_PUBLIC_MINT_URL=/mint ASSAY_MINT_PROXY=http://127.0.0.1:8108 npm run build
ASSAY_MINT_PROXY=http://127.0.0.1:8108 npx next start -H 0.0.0.0 -p 3108
```

Add assay's LAN origin (e.g. `http://<LAN_HOST>:3108`; the real host/IP is in the local `.env`) to `ARGUS_MINT_CORS_ORIGINS` (or to `MOCK_ORIGINS`, against the mock), and set `ARGUS_MINT_SIWE_DOMAIN` to its host (`<LAN_HOST>:3108`). Some wallets only sign on `localhost` or HTTPS origins.

**HTTPS on the LAN, for wallets that want it.** Put a TLS proxy in front of the build above; Caddy's internal CA is enough on a LAN. With assay on `127.0.0.1:3108`:

```
https://<LAN_HOST>:3443 {
	tls internal
	reverse_proxy 127.0.0.1:3108
}
```

Then the page's origin is `https://<LAN_HOST>:3443`: list that in `ARGUS_MINT_CORS_ORIGINS` and set `ARGUS_MINT_SIWE_DOMAIN=<LAN_HOST>:3443` (host and port, no scheme). A browser that hasn't trusted Caddy's root certificate shows a warning before the page loads; trust it (`caddy trust`, or import its root into the browser) for a clean demo.

**When the owner can't sign.** argus-mint checks the signed message on the server: it must be the challenge it issued for that draft, action and image, its domain must be `ARGUS_MINT_SIWE_DOMAIN`, its nonce works once and it expires after ten minutes, and the signer must be the card's owner. What argus-mint can't see is which page asked for the signature, so that check is the wallet's: it compares the sign-in's domain with the page's host and warns or refuses when they differ. A refused sign-in shows the wallet's own error, and when the two hosts differ assay adds which domain the sign-in named and the `ARGUS_MINT_SIWE_DOMAIN` value the page needs.

Making a draft takes as long as darkroom's render and the bio (half a minute to a few minutes). The `/mint` proxy waits up to 10 minutes for argus-mint, longer than Next's 30-second default.

**`make dev` from another machine.** `next dev` refuses its own assets to any host but localhost. It listens on loopback unless `DEV_HOST` says otherwise, so set `DEV_HOST=0.0.0.0` too, and name the address you open it as in `ASSAY_DEV_ORIGINS` (comma-separated, e.g. `DEV_HOST=0.0.0.0 ASSAY_DEV_ORIGINS=<LAN_HOST> make dev`). The production build above doesn't need it.

In docker: `docker compose --profile mock up` for the fixture mock (`COMPOSE_PROFILES` is empty in `.env.example`, so a copied env does not approve against the tape). It publishes assay on the host's loopback; `WEB_HOST=0.0.0.0` opens it to the LAN, and with the mock behind it anyone there can approve and pin without a token, so do that only on a network you trust.

### Hosted demo (static)

```bash
make pages     # the fixture as a data tape, exported to web/out/: pure static files, a hash CSP on every page
```

`.github/workflows/pages.yml` deploys it to Cloudflare Pages: a `v*` release tag deploys production (assay.dragonhound.dev), and every `dev` commit that passes CI deploys staging (`dev.argus-assay.pages.dev`, noindex). See [ADR-0010](docs/adr/0010-deploy-the-hosted-demo-through-argus-ci-and-production-from-release-tags.md).

The static build (`ASSAY_STATIC=1`) needs no argus-mint. The page answers its own calls from the tape (`web/public/data-tape/`, made from `fixture/` by `scripts/make_tape.mjs`) in the browser:
- Reviews, the owner's card editor, publishing (the recorded result) and catalogue decisions work, in the tab until reload.
- Making drafts and samples needs a GPU, so it is off. The example teaser project, with its backgrounds, tracker and teaser drafts, is there to read. Authoring it, rendering and reviewing backgrounds, making teaser drafts and training need a running argus-mint.

Today's tape is labelled Recorded: real renders and model-written bios, recorded on 2026-11-15. `fixture/` is recorded by `scripts/record_demo.py` (argus-mint's real server; stand-in backends for the sample, the GPU host's darkroom and Ollama for `make record`). [docs/demo-recording.md](docs/demo-recording.md) says what each is, how full and how distinct the card bios must be, and how to record.

## Develop

```bash
make check     # eslint, tsc, wire types match the pin, vitest, next build
make pages     # the static demo build, with its static check
make shared-check  # the vendored Dragonhound shared layer (web/vendor/dh) is unedited and current
make wire      # regenerate the wire types after changing web/schema/pins.json (npm run wire:pull fetches a new pin)
make sample-fixture  # re-record fixture/ with argus-mint (MINT=...) on stand-ins: no GPU, no network
make record-dry      # the same run as make record, on stand-ins, into .record-dry/, then the tape checks
make record          # record on the GPU host (DARKROOM_URL, OLLAMA_URL), then make pages; docs/demo-recording.md
```

## License

MIT
