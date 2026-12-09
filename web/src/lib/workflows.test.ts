/**
 * packs argus-assay-3b638fb784, -3f681d9c53: a third-party action is pinned to a full commit sha, since a tag can be
 * moved to other code. argus-ci's own actions and workflows stay on `@v1`, the suite's moving major
 * (argus-cortex ADR-0006).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "..", "..", ".github", "workflows");
const workflows = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

describe("workflows", () => {
  it("pin every third-party action to a commit sha", () => {
    expect(workflows.length).toBeGreaterThan(0);
    for (const file of workflows) {
      const uses = [...readFileSync(join(dir, file), "utf8").matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
      const loose = uses.filter((u) => !u.startsWith("smk762/argus-ci/") && !/@[0-9a-f]{40}$/.test(u));
      expect(loose, file).toEqual([]);
    }
  });

  // pack-argus-assay-024633687e: the token's scope is written down, not the repository's default (read/write on push).
  it("set the token's permissions at the top, contents read unless a job needs more", () => {
    for (const file of workflows) {
      const text = readFileSync(join(dir, file), "utf8");
      expect(text, `${file} has no top-level permissions`).toMatch(/^permissions:\s*\n(?:\s+\S.*\n)*?\s+contents:\s*read\b/m);
      expect(text, `${file} grants write-all`).not.toMatch(/^\s*permissions:\s*write-all/m);
    }
  });
});
