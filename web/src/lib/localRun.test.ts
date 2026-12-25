/**
 * How the Makefile and docker-compose.yaml run assay and its mock on this machine, read as text: what each listens on
 * and which pages the mock takes writes from.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const makefilePath = fileURLToPath(new URL("../../../Makefile", import.meta.url));
const makefile = readFileSync(makefilePath, "utf8");
const compose = readFileSync(new URL("../../../docker-compose.yaml", import.meta.url), "utf8");

/** Matches any spelling of `--hostname 0.0.0.0`, `--hostname=0.0.0.0`, `-H 0.0.0.0`, `-H=0.0.0.0`, `-H0.0.0.0`, or `-H"0.0.0.0"`. */
const HOSTNAME_ALL_IF = /(?:^|[\s=])(?:--hostname(?:=|\s+)|-H(?:=|\s+)?)["']?0\.0\.0\.0\b/;

/**
 * Each address a `docker run` in the Makefile publishes on, however it is spelled: `-p x`, `-p=x`, `-px`,
 * `--publish x` or `--publish=x` (pack-argus-assay-f98582d771, pack-argus-assay-d7c14fb7f9, pack-argus-assay-a80cc565ac).
 */
function makePublished(text: string): string[] {
  return [...text.matchAll(/(?<![\w-])(?:-p(?:=|\s+)?|--publish(?:=|\s+))(\S+)/g)].map((m) => m[1]);
}

/**
 * Each entry of each `ports:` list in a compose file (comment lines between them skipped), quoted or not, with any
 * trailing comment dropped (pack-argus-assay-897a28032e). An entry this can't read comes back whole, so it fails the
 * address check rather than being skipped. Flow style, a comment on the key, and CRLF are not skipped
 * (pack-argus-assay-42ca0143fd).
 */
function composePublished(text: string): string[] {
  const norm = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const out: string[] = [];
  for (const m of norm.matchAll(/^([ \t]*)ports:[ \t]*([^\n]*)$/gm)) {
    const indent = m[1].length;
    const inline = m[2].replace(/#.*$/, "").trim();
    // Flow style (`ports: ["0.0.0.0:1:1"]`) or any other inline value is unreadable, so the address
    // check fails instead of the port being skipped (pack-argus-assay-ca596923e2).
    if (inline) {
      out.push(inline);
      continue;
    }
    const lines = norm.slice((m.index ?? 0) + m[0].length + 1).split("\n");
    for (const line of lines) {
      if (line.trim() === "" || /^[ \t]*#/.test(line)) continue;
      const lineIndent = line.match(/^[ \t]*/)?.[0].length ?? 0;
      if (lineIndent < indent || (lineIndent === indent && !/^[ \t]*-(?:[ \t]|$)/.test(line))) break;
      const item = line.match(/^[ \t]*-[ \t]+(.*)$/);
      if (!item) {
        out.push(line.trim());
        continue;
      }
      const entry = item[1].match(/^(?:"([^"]*)"|'([^']*)'|([^\s"'#]+))\s*(?:#.*)?$/);
      out.push(entry ? (entry[1] ?? entry[2] ?? entry[3]) : item[1]);
    }
  }
  return out;
}

describe("running assay locally", () => {
  // pack-argus-assay-441a9876c6: `make dev` is the host's loopback, as the mock is; the LAN is DEV_HOST=0.0.0.0.
  it("publishes every port on an address, loopback unless DEV_HOST says otherwise", () => {
    const published = makePublished(makefile);
    expect(published.length).toBeGreaterThan(0);
    for (const p of published) expect(p, p).toMatch(/^(?:127\.0\.0\.1|\$\(DEV_HOST\)):/);
    expect(makefile).toMatch(/^DEV_HOST \?= 127\.0\.0\.1$/m);
    // `--hostname`, `--hostname=` and `-H` (with or without `=` or space) are the same flag. `-P` publishes every port.
    expect(makefile).not.toMatch(HOSTNAME_ALL_IF);
    expect(makefile).not.toMatch(/(?<![\w-])(?:-P|--publish-all)(?![\w-])/);
  });

  // pack-argus-assay-46f45e46b6: in compose too, so the mock (which checks no token) isn't on the LAN through the page.
  it("publishes the compose services on loopback unless WEB_HOST says otherwise", () => {
    const published = composePublished(compose);
    expect(published.length).toBeGreaterThan(1);
    for (const p of published) expect(p, p).toMatch(/^(?:127\.0\.0\.1|\$\{WEB_HOST:-127\.0\.0\.1\}):/);
  });

  // pack-argus-assay-f98582d771, pack-argus-assay-897a28032e: no spelling of a published port slips past the reader.
  it("reads every published port, however it is written", () => {
    expect(makePublished("$(call RUN,-p 127.0.0.1:1:1 -p=0.0.0.0:2:2 --publish 0.0.0.0:3:3 --publish=0.0.0.0:4:4 -p127.0.0.1:5:5 -e X)")).toEqual([
      "127.0.0.1:1:1",
      "0.0.0.0:2:2",
      "0.0.0.0:3:3",
      "0.0.0.0:4:4",
      "127.0.0.1:5:5",
    ]);
    expect(makePublished("--no-p x node -e 1")).toEqual([]);
    expect(makePublished("docker run -H 0.0.0.0 --hostname=0.0.0.0 -P")).toEqual([]);
    const yaml = [
      "services:",
      "  web:",
      "    ports:",
      "      # a comment line",
      '      - "127.0.0.1:1:1"  # web',
      "      - '0.0.0.0:2:2' # quoted once",
      "      - 0.0.0.0:3:3 # bare",
      "      - 0.0.0.0:4:4",
      "      - target: 5",
      "",
    ].join("\n");
    expect(composePublished(yaml)).toEqual(["127.0.0.1:1:1", "0.0.0.0:2:2", "0.0.0.0:3:3", "0.0.0.0:4:4", "target: 5"]);
    // pack-argus-assay-42ca0143fd: a flow list, a comment on the key, and CRLF are not skipped.
    expect(composePublished('services:\n  web:\n    ports: ["0.0.0.0:9:9"]\n')).toEqual(['["0.0.0.0:9:9"]']);
    expect(composePublished('services:\n  web:\n    ports:  # web\n      - "127.0.0.1:8:8"\n')).toEqual(["127.0.0.1:8:8"]);
    expect(composePublished('services:\r\n  web:\r\n    ports:\r\n      - "127.0.0.1:7:7"\r\n')).toEqual(["127.0.0.1:7:7"]);
    // pack-argus-assay-d1e0b09b1c: compact YAML sequences at the same indent as `ports:` are read, not skipped.
    expect(composePublished('services:\n  web:\n    ports:\n    - "0.0.0.0:3108:3108"\n    restart: unless-stopped\n')).toEqual(["0.0.0.0:3108:3108"]);
    expect(composePublished("services:\n  web:\n    ports:\n    -\n      target: 3108\n    restart: unless-stopped\n")).toEqual(["-", "target: 3108"]);
    // pack-argus-assay-76450427ab: attached short-flag spellings like -H0.0.0.0 match the hostname guard.
    for (const bad of ["--hostname 0.0.0.0", "--hostname=0.0.0.0", "-H 0.0.0.0", "-H=0.0.0.0", "-H0.0.0.0", '-H"0.0.0.0"']) {
      expect(bad, bad).toMatch(HOSTNAME_ALL_IF);
    }
    for (const ok of ["-H127.0.0.1", "--no-H0.0.0.0", "DEV_LISTEN = $(if $(HOST_NPM),$(DEV_HOST),0.0.0.0)"]) {
      expect(ok, ok).not.toMatch(HOSTNAME_ALL_IF);
    }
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

  // pack-argus-assay-295b06478c, pack-argus-assay-c331ec07c5: `make clean` must not rm -rf paths outside .record-dry* or web/public/<dir>.
  it("refuses to clean a path outside the repo", () => {
    expect(makefile).toMatch(
      /ifneq \(\$\(filter clean,\$\(MAKECMDGOALS\)\),\)\nifeq \(\$\(filter web\/public\/%,\$\(TAPE_DIR\)\),\)\n\$\(error TAPE_DIR must be under web\/public\/ for `make clean`/,
    );
    expect(makefile).toMatch(/\$\(error TAPE_DIR must not contain \.\. \(\$\(TAPE_DIR\)\)\)/);
    expect(makefile).toMatch(/\$\(error DRY_OUT must stay inside the repo, not \$\(DRY_OUT\)\)/);
    expect(makefile).toMatch(/\$\(error DRY_OUT must not contain \.\. \(\$\(DRY_OUT\)\)\)/);
    for (const args of [
      ["DRY_OUT=."],
      ["DRY_OUT=web"],
      ["DRY_OUT=scripts"],
      ["DRY_OUT=fixture"],
      ["DRY_OUT="],
      ["DRY_OUT=.record-dry web"],
      ["DRY_OUT=.record-dry/sub"],
      ["TAPE_DIR=web/public/"],
      ["TAPE_DIR=web/public/."],
      ["TAPE_DIR=web/public/./tape"],
      ["TAPE_DIR=web/public/a/b"],
      ["TAPE_DIR=web/public/foo;bar"],
    ]) {
      const r = spawnSync("make", ["-f", makefilePath, "-n", "clean", ...args], { encoding: "utf8" });
      expect(r.status, args.join(" ")).not.toBe(0);
    }
    for (const args of [["DRY_OUT=.record-dry"], ["DRY_OUT=.record-dry-2"], ["TAPE_DIR=web/public/data-tape"]]) {
      const r = spawnSync("make", ["-f", makefilePath, "-n", "clean", ...args], { encoding: "utf8" });
      expect(r.status, args.join(" ")).toBe(0);
    }
  });

  // pack-argus-assay-99f7d0ae7c: `make fixture` must check and stage the copy before deleting the existing fixture/.
  it("keeps the existing fixture when MINT is missing, and replaces it atomically when present", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-make-fixture-"));
    try {
      mkdirSync(join(dir, "fixture"), { recursive: true });
      writeFileSync(join(dir, "fixture", "keep.txt"), "keep");
      const missing = spawnSync("make", ["-f", makefilePath, "-C", dir, "fixture", `MINT=${join(dir, "missing")}`], { encoding: "utf8" });
      expect(missing.status).not.toBe(0);
      expect(existsSync(join(dir, "fixture", "keep.txt"))).toBe(true);

      mkdirSync(join(dir, "mint", "fixtures", "api"), { recursive: true });
      writeFileSync(join(dir, "mint", "fixtures", "api", "health.json"), "{}");
      const ok = spawnSync("make", ["-f", makefilePath, "-C", dir, "fixture", `MINT=${join(dir, "mint")}`], { encoding: "utf8" });
      expect(ok.status, ok.stderr).toBe(0);
      expect(existsSync(join(dir, "fixture", "health.json"))).toBe(true);
      expect(existsSync(join(dir, "fixture", "keep.txt"))).toBe(false);
      expect(readdirSync(dir).filter((n) => n.startsWith(".fixture."))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // pack-argus-assay-6ce0e8eb85, pack-argus-assay-e02fa9818e: mock-mint refuses non-loopback WEB_HOST without ALLOW_LAN_MOCK=1,
  // and warns when NEXT_PUBLIC_MINT_URL still points at localhost on a LAN deployment.
  it("guards mock-mint against unintended LAN exposure and documents the LAN proxy path", () => {
    expect(compose).toMatch(/- WEB_HOST=\$\{WEB_HOST:-127\.0\.0\.1\}/);
    expect(compose).toMatch(/- ALLOW_LAN_MOCK=\$\{ALLOW_LAN_MOCK:-\}/);
    expect(compose).toMatch(/- NEXT_PUBLIC_MINT_URL=\$\{NEXT_PUBLIC_MINT_URL:-http:\/\/localhost:8108\}/);
    expect(compose).toMatch(/NEXT_PUBLIC_MINT_URL=\/mint/);
    expect(compose).toMatch(/ASSAY_MINT_PROXY/);
    expect(compose).toMatch(/MOCK_ORIGINS/);

    const m = compose.match(/command:\n\s+- sh\n\s+- -c\n\s+- \|\n((?:        [^\n]*\n|\n)+)/);
    expect(m, "mock-mint sh -c guard").not.toBeNull();
    const script = m![1]
      .replace(/^        /gm, "")
      .replace(/\$\$/g, "$")
      .replace(/exec node scripts\/mock_mint\.mjs\s*$/, "echo OK");

    const run = (env: Record<string, string>) =>
      spawnSync("sh", ["-c", script], { encoding: "utf8", env: { ...process.env, ...env } });

    const refused = run({ WEB_HOST: "0.0.0.0", ALLOW_LAN_MOCK: "", NEXT_PUBLIC_MINT_URL: "http://localhost:8108" });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toMatch(/ALLOW_LAN_MOCK=1/);

    const loopback = run({ WEB_HOST: "127.0.0.1", ALLOW_LAN_MOCK: "", NEXT_PUBLIC_MINT_URL: "http://localhost:8108" });
    expect(loopback.status).toBe(0);
    expect(loopback.stdout.trim()).toBe("OK");

    const lanLocalhost = run({ WEB_HOST: "0.0.0.0", ALLOW_LAN_MOCK: "1", NEXT_PUBLIC_MINT_URL: "http://localhost:8108" });
    expect(lanLocalhost.status).toBe(0);
    expect(lanLocalhost.stderr).toMatch(/NEXT_PUBLIC_MINT_URL=\/mint/);
    expect(lanLocalhost.stderr).toMatch(/MOCK_ORIGINS/);

    const lanProxy = run({ WEB_HOST: "0.0.0.0", ALLOW_LAN_MOCK: "1", NEXT_PUBLIC_MINT_URL: "/mint" });
    expect(lanProxy.status).toBe(0);
    expect(lanProxy.stderr).toBe("");
  });

  it("does not turn the fixture mock on in the example env", () => {
    const env = readFileSync(new URL("../../../.env.example", import.meta.url), "utf8");
    expect(env).toMatch(/^COMPOSE_PROFILES=$/m);
  });

  // pack-argus-assay-10e0827a8d: empty MOCK_STEP_MS falls back to 1500 instead of passing an empty string through.
  it("falls back to the default MOCK_STEP_MS when the variable is empty", () => {
    expect(compose).toMatch(/- MOCK_STEP_MS=\$\{MOCK_STEP_MS:-1500\}/);
    expect(compose).not.toMatch(/- MOCK_STEP_MS=\$\{MOCK_STEP_MS-1500\}/);
  });
});
