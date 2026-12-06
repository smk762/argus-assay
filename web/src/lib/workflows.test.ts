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
});
