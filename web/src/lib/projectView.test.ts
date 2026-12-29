/** The project page (app/projects/[id]/ProjectView.tsx), read as source: the node tests can't render it. */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../app/projects/[id]/ProjectView.tsx", import.meta.url), "utf8");

describe("the project page's editors", () => {
  // pack-argus-assay-2525306a9e: their choices come from lib/projects editorChoices, which waits for the backgrounds,
  // not from a fallback to no backgrounds while those load or fail.
  it("wait for the project's backgrounds rather than open on an empty list", () => {
    expect(page).not.toMatch(/backgrounds\.data\?\.sets\s*\?\?\s*\[\]/);
    expect(page).toMatch(/editorChoices\(lists, backgrounds\)/);
  });
});

describe("the project page's verdicts", () => {
  // pack-argus-assay-5d4c987a8a: field, text hash and policy repeat on a re-check, so a row's key also takes its position.
  it("key each stored verdict uniquely", () => {
    const key = /<tr key=\{`([^`]*)`\}[^>]*>\s*<td[^>]*>\{v\.field\}/.exec(page)?.[1];
    expect(key).toBeDefined();
    expect(key).toMatch(/\$\{i\}/);
  });

  // pack-argus-assay-4679f43393: "Counts now" is the verdict mint still holds, not every row with that field name.
  it("asks whether each stored row is the one mint still counts", () => {
    expect(page).toMatch(/verdictCountsNow\(stored, i, current\)/);
    expect(page).not.toMatch(/current\.has\(v\.field\)/);
  });
});
