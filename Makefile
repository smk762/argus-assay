# No host Node required: npm runs in the official image when `npm` isn't on PATH.
HOST_NPM := $(shell command -v npm 2>/dev/null)
DOCKER_RUN = docker run --rm -u $$(id -u):$$(id -g) -e HOME=/tmp -v $(CURDIR):/repo $(1) node:22-bookworm-slim
DOCKER_NPM = $(call DOCKER_RUN,-w /repo/web $(1)) npm
WEB_ENV = -e NEXT_PUBLIC_MINT_URL -e ASSAY_DEV_ORIGINS
NPM ?= $(if $(HOST_NPM),npm,$(call DOCKER_NPM,$(WEB_ENV)))
# The dev server is the host's loopback unless DEV_HOST says otherwise (DEV_HOST=0.0.0.0 for the LAN, README).
# In the container it listens on every interface, so the port published on DEV_HOST reaches it.
NPM_DEV ?= $(if $(HOST_NPM),npm,$(call DOCKER_NPM,-p $(DEV_HOST):$(PORT):$(PORT) $(WEB_ENV)))
DEV_LISTEN = $(if $(HOST_NPM),$(DEV_HOST),0.0.0.0)
NODE ?= $(if $(HOST_NPM),node,$(call DOCKER_RUN,-w /repo -p 127.0.0.1:$(MOCK_PORT):$(MOCK_PORT) -e MOCK_PORT=$(MOCK_PORT) -e MOCK_HOST=0.0.0.0 -e MOCK_ORIGINS -e MOCK_STEP_MS) node)
PORT ?= 3108
DEV_HOST ?= 127.0.0.1
MOCK_PORT ?= 8108
# The pages the mock takes writes from: assay on PORT (pack-argus-assay-c441300dcb).
export MOCK_ORIGINS ?= http://localhost:$(PORT),http://127.0.0.1:$(PORT)
MINT ?= ../argus-mint

.PHONY: help install dev mock fixture wire docs-pull build test lint check clean tape pages shared-check sample-fixture record-dry record

help:  ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

install:  ## Web dependencies
	cd web && $(NPM) ci

dev:  ## next dev on $(DEV_HOST):$(PORT), calling argus-mint at NEXT_PUBLIC_MINT_URL (default http://localhost:8108)
	cd web && $(NPM_DEV) run dev -- --hostname $(DEV_LISTEN) --port $(PORT)

mock:  ## Serve the fixture as an argus-mint on :$(MOCK_PORT) (no GPU, darkroom, IPFS or wallet)
	$(NODE) scripts/mock_mint.mjs

fixture:  ## Copy the recorded API fixture from argus-mint (MINT=../argus-mint)
	rm -rf fixture && cp -r $(MINT)/fixtures/api fixture

wire:  ## Regenerate the wire types from the pinned schema (web/schema/pins.json)
	cd web && $(NPM) run wire:types

docs-pull:  ## Import argus-mint's docs at the pinned commit into web/docs/mint/ and record their hashes
	cd web && $(NPM) run docs:pull

build:  ## next build
	cd web && $(NPM) run build

test:  ## vitest
	cd web && $(NPM) test

lint:  ## eslint + tsc + wire types match the pin
	cd web && $(NPM) run lint && $(NPM) run typecheck && $(NPM) run wire:check

check: lint test build  ## Everything CI runs

# ---- Static demo (assay.dragonhound.dev): the fixture as a data tape, served with no argus-mint.

TAPE_DIR ?= web/public/data-tape
# The static build serves web/public/ at the site's root, so the page finds the tape at TAPE_DIR without that prefix.
# Anywhere else the build wouldn't ship it, and the page would ask for a tape that isn't there.
TAPE_URL = /$(patsubst web/public/%,%,$(TAPE_DIR))
ifneq ($(filter pages,$(MAKECMDGOALS)),)
ifeq ($(filter web/public/%,$(TAPE_DIR)),)
$(error TAPE_DIR must be under web/public/ for `make pages`, not $(TAPE_DIR))
endif
endif
# The demo's origin: og:image and og:url are absolute (web/src/lib/siteMetadata.ts); unset, the share card is left out.
SITE_URL ?= https://assay.dragonhound.dev

tape:  ## The data tape for the static demo, from fixture/ (refuses unlisted addresses and secrets)
	$(NODE) scripts/make_tape.mjs --out $(TAPE_DIR)

pages: tape  ## Static export of the demo to web/out/, with a hash CSP on every page and a static check
	cd web && NEXT_PUBLIC_SITE_URL=$(SITE_URL) NEXT_PUBLIC_ASSAY_TAPE_URL=$(TAPE_URL) $(NPM) run build:pages

shared-check:  ## The vendored Dragonhound shared layer is unedited and matches the published v1 manifest
	$(NODE) web/vendor/dh/sync-shared.mjs --check . --against https://dragonhound.dev/brand/v1/manifest.json --allow-outdated

# ---- Recording the demo's fixture (docs/demo-recording.md). MINT is an argus-mint checkout at the
# commit the fixture's wire matches (465d8ad, 0.2.1.dev); `uv sync --all-extras` runs there first.

RECORD = uv run --project $(MINT) --all-extras python scripts/record_demo.py
DRY_OUT ?= .record-dry

sample-fixture:  ## Re-record fixture/ with stand-in backends: library art, the hand-written bios (no GPU, no network)
	cd $(MINT) && uv sync --all-extras --quiet
	$(RECORD) --out fixture

record-dry:  ## Dry run of `make record`: the same run on stand-ins into $(DRY_OUT)/, then the tape checks (no GPU)
	cd $(MINT) && uv sync --all-extras --quiet
	$(RECORD) --out $(DRY_OUT)
	$(NODE) scripts/make_tape.mjs --fixture $(DRY_OUT) --out $(DRY_OUT)-tape

record:  ## The real recording on the GPU host (DARKROOM_URL, OLLAMA_URL) into fixture/, then `make pages`
	@test -n "$(DARKROOM_URL)" -a -n "$(OLLAMA_URL)" || { echo "record: set DARKROOM_URL and OLLAMA_URL (the GPU host's argus-darkroom and Ollama)"; exit 1; }
	cd $(MINT) && uv sync --all-extras --quiet
	$(RECORD) --real --darkroom $(DARKROOM_URL) --ollama $(OLLAMA_URL) --out fixture $(if $(LIBRARY),--library $(LIBRARY))
	$(MAKE) pages

clean:  ## Remove build output
	rm -rf web/.next web/out $(TAPE_DIR) $(DRY_OUT) $(DRY_OUT)-tape
