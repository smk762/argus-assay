---
status: proposed
date: 2026-11-25
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [ci, deploy, static-demo, argus-ci]
---

# 0010. Deploy the hosted demo through argus-ci's pages-deploy, with production from release tags

## Context and problem

The hosted demo at assay.dragonhound.dev had no deploy workflow, so a merge reached the site only when someone built
and uploaded it by hand. This surfaced when the dh-shared 1.2.11 resync needed every demo redeployed (#72).

Across the suite, 15 hand-kept deploy workflows had drifted: some deployed before CI passed, some didn't check the
secrets existed, some had no live check, and some could be overwritten by an older run (smk762/argus-ci#46).

## Decision drivers

- A merge should update the site with no manual step, and a failing test should stop the deploy (#72, "Done when").
- A slow CI run must not roll the site back to an older commit (#73).
- One shared deploy, rather than many drifting copies (smk762/argus-ci#46).
- The suite's standard is `prod-from: tag` (smk762/argus-ci#47).

## Considered options

1. **Deploy from `main` on push.** Proposed in #72, following argus-lightbox. Not chosen in #73: decided with the
   maintainer, because `main` was behind and lacked the dh-shared 1.2.11 resync.
2. **Production from every `dev` commit that passed CI.** Chosen in #73, kept through #79 as `prod-from: dev`.
3. **Production from `v*` tags, `dev` to staging (`prod-from: tag`).** Chosen in #80, following smk762/argus-ci#47.

## Decision

The sequence, as merged:

- **#73:** `.github/workflows/pages.yml` builds with `make pages` and deploys `web/out` to the Cloudflare Pages project
  `argus-assay` after a successful push CI on `dev`. It reruns the web tests (a manual dispatch doesn't wait for CI),
  skips a commit `dev` has moved past, checks that this build is live, and skips the upload with a notice when the
  Cloudflare secrets are missing.
- **#78:** deployed pages are sent to IndexNow through argus-ci's IndexNow action (smk762/argus-ci#45). A refusal is a
  warning and never fails the deploy.
- **#79:** the workflow moves onto argus-ci's shared `pages-deploy` action (smk762/argus-ci#46) with `prod-from: dev`,
  so the live site doesn't change. The action waits for CI, never lets an older commit replace a newer one, pins
  wrangler, checks the site serves this commit (`/deploy.txt`), and runs IndexNow on production, replacing #78's
  separate steps.
- **#80:** `prod-from: tag`. A `v*` tag deploys production (the custom domain); each `dev` commit that passes CI deploys
  staging at `https://dev.argus-assay.pages.dev` (noindex). Nothing else in the repo runs on `v*` tags.

Today `pages.yml` runs `pages-deploy@v1` with `step: check` and `prod-from: tag`, then the build, then `step: deploy`.

## Consequences

- Good: no manual deploy; a failing test, a missing secret or a stale commit stops the deploy (#73, #79).
- Good: production changes only on a release (#80).
- Bad: until the next `v*` tag, production stays on the last `dev` deploy from before #80 (#80). The latest tag is
  v0.3.0, which predates #80 (`git ls-remote --tags`).
- Bad: README.md "Hosted demo (static)" still said every passing `dev` commit deploys the site after #80; it was
  corrected with this record (#81).

## When to revisit

Not recorded.

## Sources

- smk762/argus-assay#72 (the issue: no deploy workflow).
- smk762/argus-assay#73 (deploy from `dev`, and why not `main`).
- smk762/argus-assay#78 (IndexNow).
- smk762/argus-assay#79 (argus-ci `pages-deploy`, `prod-from: dev`).
- smk762/argus-assay#80 (`prod-from: tag`).
- smk762/argus-ci#45 (the IndexNow action), smk762/argus-ci#46 (`pages-deploy`), smk762/argus-ci#47 (the move to
  `prod-from: tag`).
- `.github/workflows/pages.yml`.
