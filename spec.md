# argus-assay: spec

The standalone review UI for [argus-mint](https://github.com/smk762/argus-mint), as [safelight](https://github.com/smk762/argus-safelight) is for argus-darkroom and [cull](https://github.com/smk762/argus-cull) is for argus-curator. An assay office tests the metal and stamps the hallmark before a coin leaves the mint. Here, people check each card before it is pinned or signed, and each template, frame and bio template before any card uses them.

**The server is the product.** Assay is a client of `argus-mint serve`:
- **It decides nothing.** Statuses, who is still to review, and what the server can do (`/health.capabilities`) all come from argus-mint.
- **It shows the record**, without reclassifying anything.
- **It disables what the server won't do**, and checks again in the API client before sending a write.

## Pages

1. **Review queue** (`/`).
   - **Filters:** drafts by status (pending, approved, rejected, published), plus "Needs the moderator".
   - **Each card shows** the card image, its name, the owner's address, and who is still to review.
2. **Draft** (`/drafts/{id}`).
   - **The image:** the card image the reviewers judge (with its sha256), and the unframed render beside it.
   - **Moderator:** approve or reject with a note, sent with the moderator token. Each role decides once, and a rejection closes the draft.
   - **Auto-moderation:** argus-mint may record the moderator's approval itself (reviewer `auto: platform checks`) when its platform checks pass on the current image. The page says which checks passed, and the review is tagged `auto`. When the checks hold the draft, the page lists why and it waits for a person. Assay only shows `auto_check`; it doesn't act on it.
   - **Owner:**
     - Approve or reject with the wallet the card is minted to.
     - argus-mint issues a Sign-In with Ethereum challenge naming the draft, the decision and the image hash. The wallet signs it and assay relays it.
     - The wallet must be the card's `to`.
   - **Publish:** for an approved draft, pin and sign; then show the CIDs, content hash and voucher.
   - **Customise (owner only):** text fields plus style controls.
     - **Locked frames:** a frame with `style_locked` hides every style control below; only the text can change.
     - **Border:** a tint and its strength.
     - **Each text slot:** text colour, an effect (none, shadow, outline or glow) with its colour, and a background (colour, opacity, corner radius, padding).
     - **Colour:** one colour wheel (hue around, saturation outward, a brightness slider, a hex field) sets whichever colour is selected. Any colour is allowed. On the wheel, the arrow keys turn the hue and move the saturation (Shift for finer steps).
     - **Preview:** the card drawn as SVG.
       - The art goes in the window.
       - The overlay goes through an sRGB `feColorMatrix` with `lib/style.tintMatrix`, the same numbers as argus-mint's `frames.tint_matrix`.
       - Text goes where `POST /frames/…/layout` says, in the frame's fonts.
       - Text is set with unhinted advances (`text-rendering: geometricPrecision`), as Pillow lays a line out.
       - A glow is blurred as Pillow blurs it, colour and alpha separately, so it darkens as it fades.
       - A frame's `effects` (lens, scanlines, noise, colour fringing, vignette) aren't drawn. When the frame's `effects` (from `GET /frames`) isn't empty, the preview says "effects not previewed: the baked PNG is what's reviewed". Nothing else decides it.
     - **Confirm:** signing with the card's wallet sends one edit, and argus-mint bakes the PNG. That PNG is what the moderator and the owner then review.
     - **The moderator never edits.**
   - **How it was made:** the template, frame, seed, checkpoint, LoRAs, the library entry (when the art came from the library), render attempts, bio and bio attempts, display texts, and reviews.
3. **New draft** (`/new`).
   - Approved templates, frames and bio templates only.
   - Every variable is a dropdown from the template's fixed list. **There is no free-text prompt.**
   - Fields: the name (shown on the card, never sent to a model), the owner's wallet, the asset key and seed, and display text for the frame's own slots (class, stats...).
   - **Art:** *Render now* or *From the library*. The choice is offered only when `/health.capabilities.library` is true.
     - **Render now:** disabled when `/health.backends.darkroom` is false.
       - **Checkpoint:** from the template's own list (`model`, then `models`), grouped by family (the checkpoint's top folder: `sdxl`, `flux`…) when there is more than one. Sent as `model`, and left out for the default.
       - **LoRAs:** from the template's `lora_options` only: those that pair with the chosen checkpoint, each at one of its reviewed weights, at most `max_loras`. Sent as `loras`, and left out when none is picked. The template's own `loras` are shown as always applied.
     - **From the library:** pick an entry, filtered by checkpoint and by any variable. The entry fixes the variables, seed and checkpoint, so they are shown read-only and only `library: <id>` is sent. `/new?library=<id>` preselects one. argus-mint refuses an entry the chosen template wouldn't render exactly, and its message is shown as it is.
   - The bio template is disabled when `/health.capabilities.write_bios` is false.
4. **Library** (`/library`). The pre-rendered portraits, when the server has them.
   - One row per variable combination, one column per checkpoint, with the columns grouped by family when there is more than one. A row uses the same variables and seed on every checkpoint.
   - A portrait opens full size, with a link to make a card from it.
5. **Catalogue** (`/catalogue`, `/catalogue/{template|frame|bio}/{id}/{version}`). Every file, every status, with its hash. A teaser project's own frame has a two-part id (`<project>/<name>`), so its page is one level deeper (`/catalogue/frame/<project>/<name>/{version}`).
   - **Template:** prompt, negative prompt, variable lists, size and the number of combinations; the default checkpoint and the others allowed; sampling and negative prompt, and each family's own; the LoRAs always applied, and the LoRA options with their weights, trigger words and checkpoints.
   - **Frame:**
     - The overlay with the art window and text slots drawn on it.
     - The project it belongs to, for a project's own frame, and its effects in order, each with its parameters as recorded.
     - The best render size for the window, and a warning when square renders would be cropped.
     - A live preview on any draft's or sample's art, with editable name, bio and slot text.
   - **Bio template:** model, system prompt, prompt and limits.
   - **Render samples:** cards from any status of template, frame and bio template, on any of the template's checkpoints and with any of its LoRA options, run as a background job.
   - **Decision:** approve a draft or retire an approved file. argus-mint writes `status`, `approved_by` and `approved_at` into the file. A retired file keeps its hash.
6. **Samples** (`/samples`, `/samples/{id}`). The jobs, polled until done. Each sample shows its framed image, variables, bio, and render and bio attempts, with a link to preview its frame on that art. Samples are never pinned, signed or minted.

7. **Teaser projects** (`/projects`, `/projects/{id}`, `/projects/{id}/tracker`). The files behind image + quote teasers (argus-mint's docs/projects.md), their review, their layers, and where each teaser stands.
   - **Each kind in its own section:** the project, identities, scenes, lines and teaser links. Each file shows its status (mark and word), hash, path, who approved it and when, and its content laid out to read (and as sent).
   - **Checks, as argus-mint reports them:** problems as its sentences; a spoiler hold only as "Held by spoiler rule N"; SingGuard's verdicts per file and field, with the policy, when each was checked and whether argus-mint still counts it. When no darkroom is configured, the page says nothing can be approved.
   - **Editors (moderator token, `capabilities.author_catalogue`):** structured fields per kind. Free text only for the authored texts (prompt, negative, a line's text, published wording and source, the title, attribution, alt text). Presence, provenance, a line's voice, frames, checkpoints, samplers and the files a teaser links (by id and version) are picked from lists; ids and labels are typed only as identifiers. A draft is saved over itself; an approved or retired file is saved as the next version.
   - **Frames:** the project's own frames (`GET /frames` gives each its `project`), each with its status, hash and file, linked to its catalogue page, where it is reviewed. The editors offer the project's own frames and the global ones, grouped; another project's frame only when the file already names it (argus-mint reports that as a problem).
   - **Decision:** approve a draft file or retire an approved one, gated the same way. A refusal (409) is shown as argus-mint's message, word for word.
   - **References** show their argus-cortex provenance (kind, source, licence, release hash, generator) and never the person a consented one names. A reference problem is one of argus-mint's problems.
   - **Backgrounds, per scene** (`capabilities.backgrounds`, moderator token):
     - start the job that renders the scene's missing backgrounds;
     - see the job's status and the images, each with its status (mark and word), sha256, seed and attempts, and the review with its note;
     - approve or reject each pending one;
     - see the backgrounds not rendered, and whether each is final.
     - A running job is asked about again until argus-mint says it is done or failed. The teaser links editor picks a teaser's background from its scene's set.
   - **LoRA training, on each embodied identity** (moderator token; without one the page says so and asks for nothing):
     - each step's status, as argus-mint works it out (mark and word), and its last run's times, sibling ids (curator's scan, forge's run, proof's run) and error;
     - every run's inputs and outputs;
     - the candidates (thumbnails: the first loads at once, the rest lazily), the selection, the captions, the LoRA, proof's evaluation, and what was pinned.
     - One button, "Run <next>", starts argus-mint's `next` step and no other (`capabilities.identity_training`).
   - **Nothing is worked out here:** no status, verdict or readiness is derived or counted.
   - **Tracker** (`/projects/{id}/tracker`):
     - One row per teaser of the newest approved links, with argus-mint's stages: quote final, concept chosen, image made, posted, minted. Each is shown as "✓ Reached" or "○ Not yet".
     - Each row also shows the chosen background (a link to it) and the teaser's drafts (links, with status, `awaiting`, the links version and whether each is current).
     - Nothing is counted.
     - Below the table, **Make a teaser draft** (`capabilities.teasers`): pick T<n> from the tracker's list and give the owner's wallet. argus-mint's refusal (409) is shown word for word.
8. **A teaser draft** (`/drafts/{id}` with `kind: "teaser"`): reviewed as a card is (the moderator, then the owner's wallet).
   - **Hidden:** the card editor and the bio. A teaser's text is its reviewed line's.
   - **How this teaser was made** replaces the template record:
     - each linked file (project, teaser links, line, identity, scene, frame) by id, version and hash;
     - the presence, the background (id and sha256, linked), the alt text and the texts;
     - for an embodied identity, the inpainting request: checkpoint, LoRAs, sampling, size, seed, input image and mask hashes, denoise; and every render attempt.
   - **Platform checks** (any draft's `auto_check`, shown as recorded):
     - the checks that passed, what held it (always shown, not only when it passed), and whether it is for an earlier image;
     - for a teaser, argus-proof's identity check: its outcome (mark and word), the reason, the score and `min_score` as numbers, the crop, the export, the scorer and its weights' hash.
     - "Run the identity check again" (`identity_check` and `moderate`) for a pending teaser.
   - **Mint (optional)** replaces Publish: pin and sign, as for a card.
   - **Posts:** where, the URL, when, who reported it, and the sha256 of the bytes posted. Recording a post is argus-herald's job (`POST /drafts/{id}/posted`, its own token), not the page's.

## What it does not do

- **No free-text prompts**, except catalogue authoring of a teaser project's files (moderator only, checked by argus-mint on save, nothing rendered until approved).
- **No stats.** Display text is the consumer's; argus-mint draws it and doesn't store it as stats.
- **No marketplace, payouts or minting.** The owner's wallet sends the voucher with the consumer's app or `argus-mint submit`.
- **No posting.** argus-herald posts approved teasers and reports each post to argus-mint; the page shows the record.
- **No storing the moderator token beyond the tab** (sessionStorage).

## Wire

- **Types:** generated from argus-mint's `schema/mint-wire.schema.json`, pinned by tag (or commit) and sha256 in `web/schema/pins.json`. `npm run wire:check` fails on drift.
- **Version check:** assay understands wire 1.x and 2.x, and warns when `/health.wire_version` has another major.

## Demo mode

`scripts/mock_mint.mjs` serves `fixture/` (recorded by `scripts/record_demo.py`, a copy of argus-mint's `scripts/api_fixture.py`) as an argus-mint on :8108, with state in memory:
- reviews, catalogue decisions and publishing stick until it restarts
- teaser project files are saved and reviewed in memory (`scripts/mock_projects.mjs`); with no darkroom behind it, SingGuard judges nothing, so a file without a verdict that still holds can't be approved
- a teaser's layers (`scripts/mock_teasers.mjs`):
  - the recorded backgrounds, tracker and training views are served;
  - a background review and a post are kept in memory;
  - a teaser draft is a copy of the newest recorded draft of its number;
  - the tracker's drafts and draft-based stages, and `/posts/ready`, are read from the drafts as they are now;
  - a background job, a training step and the identity check answer 503 (no darkroom, siblings or proof behind it).
  - `MOCK_FIXTURE` serves another recording, such as a dry run's.
- samples "render" one every `MOCK_STEP_MS`
- the library is served when the fixture has one (`library.json` and `library/<id>.jpg` thumbnails); a draft from it records the entry, but keeps the fixture's image
- "Approve as demo owner" stands in for the wallet; the mock checks no signature

**Hosted demo** (`make pages`, static). The same behaviour runs in the browser (`lib/demoMint.ts`) over a tape made from `fixture/` (`scripts/make_tape.mjs`). There is no server and no token, and state lasts until reload.
- **Tape paths:** the images and fonts sit under the fixture's own paths. A project's own frame (`<project>/<name>`) is in nested directories, `frames/<project>/<name>/<version>/`, in `make_tape.mjs`, `lib/tape.ts` and the mock alike.
- **Off:** drafts and samples can't be made (they need a GPU), the frame preview is hidden (argus-mint composites it), and teaser project files can't be saved or reviewed (the recorded example project is there to read). A teaser's layers are read-only too: its backgrounds, tracker, teaser drafts (which can be reviewed like cards), posts and training view are shown as recorded. Starting a job, reviewing a background, making a teaser draft, recording a post, the identity check and training are off.
- **No wallet:** the demo owner signs instead, and wallet buttons are hidden.
- **Label:** the header says Sample data or Recorded, from the tape. [docs/demo-recording.md](docs/demo-recording.md) covers what a real recording needs.
