/** scripts/docs-pull.mjs --check, the opsec gate over argus-mint's imported docs, run on a copy of the committed ones. */
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

const web = join(__dirname, "..", "..");

let copy: string;
beforeEach(() => {
  copy = mkdtempSync(join(tmpdir(), "assay-docs-pull-"));
  // The script finds docs/mint/ from its own path, so a copied script reads the copied docs.
  cpSync(join(web, "scripts", "docs-pull.mjs"), join(copy, "scripts", "docs-pull.mjs"));
  cpSync(join(web, "docs", "mint"), join(copy, "docs", "mint"), { recursive: true });
  symlinkSync(join(web, "node_modules"), join(copy, "node_modules"), "dir");
});
afterEach(() => rmSync(copy, { recursive: true, force: true }));

/** The gate's exit code and output, with `text` added to the end of `file`. */
function check(file?: string, text = "") {
  if (file) appendFileSync(join(copy, "docs", "mint", file), `\n${text}\n`);
  const run = spawnSync(process.execPath, [join(copy, "scripts", "docs-pull.mjs"), "--check"], {
    encoding: "utf8",
    env: { ...process.env, OPSEC_DENYLIST: "", OPSEC_NO_DENYLIST: "1" },
  });
  return { status: run.status, text: `${run.stdout}${run.stderr}` };
}

describe("docs-pull --check", () => {
  it("passes the committed docs, NAME@WEIGHT in docs/cli.md included", () => {
    const { status, text } = check();
    expect(status, text).toBe(0);
  });

  it.each(["docs/api.md", "docs/review.md", "docs/cli.md"])("refuses an ssh login in %s", (file) => {
    const { status, text } = check(file, "Run `ssh operator@renderbox` first.");
    expect(status).toBe(1);
    expect(text).toContain('user-at-host ("operator@renderbox")');
  });

  it("passes the placeholder in docs/cli.md only", () => {
    const { status, text } = check("docs/api.md", "NAME@WEIGHT");
    expect(status).toBe(1);
    expect(text).toContain("docs/api.md:");
  });

  it("allows NAME@WEIGHT appended to docs/cli.md", () => {
    const { status, text } = check("docs/cli.md", "NAME@WEIGHT");
    expect(status, text).toBe(0);
  });
});
