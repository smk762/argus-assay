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
