/**
 * How the Makefile and docker-compose.yaml run assay and its mock on this machine, read as text: what each listens on
 * and which pages the mock takes writes from.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const makefile = readFileSync(new URL("../../../Makefile", import.meta.url), "utf8");
const compose = readFileSync(new URL("../../../docker-compose.yaml", import.meta.url), "utf8");

describe("running assay locally", () => {
  // pack-argus-assay-441a9876c6: `make dev` is the host's loopback, as the mock is; the LAN is DEV_HOST=0.0.0.0.
  it("publishes every port on an address, loopback unless DEV_HOST says otherwise", () => {
    const published = [...makefile.matchAll(/-p (\S+)/g)].map((m) => m[1]);
    expect(published.length).toBeGreaterThan(0);
    for (const p of published) expect(p, p).toMatch(/^(?:127\.0\.0\.1|\$\(DEV_HOST\)):/);
    expect(makefile).toMatch(/^DEV_HOST \?= 127\.0\.0\.1$/m);
    expect(makefile).not.toMatch(/--hostname 0\.0\.0\.0/);
  });

  // pack-argus-assay-46f45e46b6: in compose too, so the mock (which checks no token) isn't on the LAN through the page.
  it("publishes the compose services on loopback unless WEB_HOST says otherwise", () => {
    // Each entry of each `ports:` list (comments between them skipped).
    const published = [...compose.matchAll(/^\s*ports:\n((?:\s*(?:#.*|- .*)\n)+)/gm)].flatMap((m) =>
      [...m[1].matchAll(/^\s*- "?([^"\n]+)"?$/gm)].map((e) => e[1]),
    );
    expect(published.length).toBeGreaterThan(1);
    for (const p of published) expect(p, p).toMatch(/^(?:127\.0\.0\.1|\$\{WEB_HOST:-127\.0\.0\.1\}):/);
  });

  // pack-argus-assay-c441300dcb: the mock's origins follow the port assay is served on, not a fixed 3108.
  it("lets the mock take writes from assay on the port it is served on", () => {
    expect(compose).toMatch(/MOCK_ORIGINS=\$\{MOCK_ORIGINS:-http:\/\/localhost:\$\{PORT:-3108\},http:\/\/127\.0\.0\.1:\$\{PORT:-3108\}\}/);
    expect(makefile).toMatch(/^export MOCK_ORIGINS \?= http:\/\/localhost:\$\(PORT\),http:\/\/127\.0\.0\.1:\$\(PORT\)$/m);
  });

  // pack-argus-assay-942548eea2: the page is told the tape's URL from TAPE_DIR, which `make pages` keeps under web/public/.
  it("serves the static demo's tape from where `make tape` wrote it", () => {
    expect(makefile).toMatch(/^TAPE_URL = \/\$\(patsubst web\/public\/%,%,\$\(TAPE_DIR\)\)$/m);
    expect(makefile).toMatch(/ifeq \(\$\(filter web\/public\/%,\$\(TAPE_DIR\)\),\)\n\$\(error TAPE_DIR must be under web\/public\//);
    expect(makefile).toMatch(/NEXT_PUBLIC_ASSAY_TAPE_URL=\$\(TAPE_URL\) /);
  });
});
