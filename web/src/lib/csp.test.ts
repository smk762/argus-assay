// scripts/csp.mjs, the static demo's post-build CSP step: it must run however `node` was pointed at it.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const CSP = fileURLToPath(new URL("../../scripts/csp.mjs", import.meta.url));

describe("scripts/csp.mjs", () => {
  it("runs as a script through a symlink whose path a file URL escapes", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay csp #"));
    try {
      const link = join(dir, "csp.mjs");
      symlinkSync(CSP, link);
      const env = { ...process.env, ASSAY_STATIC: "", NEXT_PUBLIC_ASSAY_STATIC: "" };
      // Not the static build, so it says so and writes nothing; silence would mean it never ran.
      expect(execFileSync(process.execPath, [link, dir], { env, encoding: "utf8" })).toMatch(/csp: skipped/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // pack-argus-assay-5759ae7045: pages already in out/ are a deploy. Skipping the CSP must not exit 0.
  it("refuses to leave exported pages without a CSP", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-csp-"));
    try {
      writeFileSync(join(dir, "index.html"), "<!DOCTYPE html><html><head></head><body></body></html>");
      const env = { ...process.env, ASSAY_STATIC: "", NEXT_PUBLIC_ASSAY_STATIC: "" };
      expect(() => execFileSync(process.execPath, [CSP, dir], { env, encoding: "utf8" })).toThrow(/refusing to ship pages with no Content-Security-Policy/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("hashes an inline script whose attribute name ends in src", async () => {
    const { inlineScriptHashes } = await import("../../scripts/csp.mjs");
    expect(inlineScriptHashes('<script data-src="x">a()</script>')).toHaveLength(1);
    expect(inlineScriptHashes('<script src="/a.js"></script><script type="module" src = "/b.js"></script>')).toEqual([]);
  });

  it("refuses a tape URL that a browser resolves to another origin", async () => {
    const { sameOriginTape } = await import("../../scripts/csp.mjs");
    for (const url of ["https://evil.example/t", "//evil.example/t", "/\\evil.example/t", "/\t/evil.example/t", "/\n/evil.example/t"])
      expect(() => sameOriginTape(url), JSON.stringify(url)).toThrow(/must be a path on this site/);
    expect(sameOriginTape("/data-tape")).toBe("/data-tape");
    expect(sameOriginTape(undefined)).toBe("/data-tape");
  });

  it("gives the same page when run again over its own output", async () => {
    const { withCsp } = await import("../../scripts/csp.mjs");
    const page = '<html><head><meta charset="utf-8"/><script>boot()</script></head><body></body></html>';
    const once = withCsp(page, "", "/dh-theme.js");
    expect(withCsp(once, "", "/dh-theme.js")).toBe(once);
    const other = page.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="default-src *"/>');
    expect(() => withCsp(other)).toThrow(/already has a CSP/);
  });

  it("does nothing when imported", async () => {
    const mod = await import("../../scripts/csp.mjs");
    expect(typeof mod.withCsp).toBe("function");
  });
});
