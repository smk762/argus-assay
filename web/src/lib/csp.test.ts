// scripts/csp.mjs, the static demo's post-build CSP step: it must run however `node` was pointed at it.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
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

  it("does nothing when imported", async () => {
    const mod = await import("../../scripts/csp.mjs");
    expect(typeof mod.withCsp).toBe("function");
  });
});
