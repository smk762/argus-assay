/**
 * packs argus-assay-3b638fb784, -3f681d9c53: a third-party action is pinned to a full commit sha, since a tag can be
 * moved to other code. argus-ci is pinned the same way; the `# v1.x.y` comment beside the sha names the release
 * (argus-cortex ADR-0006). An `@v1` ref would move, so it is not an exemption.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "..", "..", ".github", "workflows");
const workflows = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

/** The top-level `permissions:` block only: the next line that is not indented ends it. */
function topLevelPermissions(text: string): string {
  return text.match(/^permissions:[ \t]*\n((?:[ \t]+\S.*\n)*)/m)?.[1] ?? "";
}

describe("workflows", () => {
  it("pin every third-party action to a commit sha", () => {
    expect(workflows.length).toBeGreaterThan(0);
    for (const file of workflows) {
      const uses = [...readFileSync(join(dir, file), "utf8").matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
      const loose = uses.filter((u) => !/@[0-9a-f]{40}$/.test(u));
      expect(loose, file).toEqual([]);
    }
  });

  // pack-argus-assay-024633687e: the token's scope is written down, not the repository's default (read/write on push).
  it("set the token's permissions at the top, contents read unless a job needs more", () => {
    for (const file of workflows) {
      const text = readFileSync(join(dir, file), "utf8");
      expect(topLevelPermissions(text), `${file} has no top-level contents: read`).toMatch(/^[ \t]+contents:[ \t]*read\b/m);
      expect(text, `${file} grants write-all`).not.toMatch(/^\s*permissions:\s*write-all/m);
    }
  });

  // pack-argus-assay-34ef6b6e9a: a job's `contents: read` does not stand in for the top-level block.
  it("does not treat a job's contents: read as the top-level permission", () => {
    const text = ["permissions:", "  id-token: write", "", "jobs:", "  build:", "    permissions:", "      contents: read", ""].join("\n");
    expect(topLevelPermissions(text)).not.toMatch(/^[ \t]+contents:[ \t]*read\b/m);
  });

  // pack-argus-assay-f7743737b7: a release tag deploys to production only after CI has passed on its commit.
  it("deploy a release tag only once CI has passed on its commit", () => {
    const pages = readFileSync(join(dir, "pages.yml"), "utf8");
    const gate = pages.indexOf("actions/workflows/ci.yml/runs?head_sha=$SHA");
    expect(gate, "pages.yml looks up CI on the tag's commit").toBeGreaterThan(0);
    expect(pages.slice(pages.lastIndexOf("- if:", gate), gate)).toMatch(/startsWith\(github\.ref, 'refs\/tags\/'\)/);
    const beforeDeploy = pages.slice(gate, pages.indexOf("step: deploy"));
    expect(beforeDeploy).toMatch(/"completed success"\) [^\n]*exit 0/);
    expect(beforeDeploy).toMatch(/completed\*\)[^\n]*exit 1/);
    expect(gate).toBeLessThan(pages.indexOf("step: deploy"));
  });
});
