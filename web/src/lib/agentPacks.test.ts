// Packs 1bd5f5dd66, dee7207771, 4fe0331911: the always-on rule does not fetch remote instructions.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const read = (rel: string) => readFileSync(`${root}/${rel}`, "utf8");

describe("agent pack instructions", () => {
  it("points at the reviewed process and does not fetch one", () => {
    for (const rel of [".cursor/rules/agent-coding-packs.mdc", "AGENTS.md"]) {
      const text = read(rel);
      expect(text, rel).not.toMatch(/\bcurl\b/);
      expect(text, rel).not.toMatch(/agent-flow/);
      expect(text, rel).not.toMatch(/house-rules/);
      expect(text, rel).toMatch(/docs\/agent-audit\.md/);
      expect(text, rel).toMatch(/only when the user asks/);
    }
    const process = read("docs/agent-audit.md");
    expect(process).toMatch(/https:\/\//);
    expect(process).toMatch(/Do not fetch/);
    expect(process).not.toMatch(/\bcurl\b/);
  });
});
