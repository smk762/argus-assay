// bombadil/relax-csp.mjs, the Bombadil job's test-only CSP step: it loosens script-src alone, and only when run as a
// script. An import (this one) must leave any out/ as it is.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const CSP = "default-src 'self'; script-src 'self' 'sha256-AAAA+/aa=' 'sha256-BBBB+/bb='; style-src 'self' 'unsafe-inline'; connect-src 'self'; require-trusted-types-for 'script'";
const page = (csp: string) => `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${csp}"/></head><body></body></html>`;

let dir: string | null = null;
const cwd = process.cwd();
afterEach(() => {
  process.chdir(cwd);
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("bombadil/relax-csp.mjs", () => {
  it("rewrites nothing when imported", async () => {
    dir = mkdtempSync(join(tmpdir(), "relax-csp-"));
    const file = join(dir, "out", "index.html");
    mkdirSync(join(dir, "out"));
    writeFileSync(file, page(CSP));
    process.chdir(dir);
    await import("../../bombadil/relax-csp.mjs");
    expect(readFileSync(file, "utf8")).toBe(page(CSP));
  });

  it("swaps the script hashes for 'unsafe-inline' and leaves every other directive", async () => {
    const { relaxed } = await import("../../bombadil/relax-csp.mjs");
    expect(relaxed(page(CSP))).toBe(page(CSP.replace("script-src 'self' 'sha256-AAAA+/aa=' 'sha256-BBBB+/bb='", "script-src 'self' 'unsafe-inline'")));
    // Twice in a row: the pattern keeps no state between pages.
    expect(relaxed(page(CSP))).toBe(relaxed(page(CSP)));
  });

  it("refuses a page with no hashed script-src rather than passing it through", async () => {
    const { relaxed } = await import("../../bombadil/relax-csp.mjs");
    expect(() => relaxed("<html></html>")).toThrow(/no CSP/);
    expect(() => relaxed(page("default-src 'self'; script-src 'self'"))).toThrow(/no hashed script-src/);
  });
});
