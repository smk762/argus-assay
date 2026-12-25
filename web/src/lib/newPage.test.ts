/** The new-draft page (app/new/page.tsx), read as source: the node tests can't render it. */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../app/new/page.tsx", import.meta.url), "utf8");

describe("the new-draft page", () => {
  // pack-argus-assay-838a76a948: argus-mint (library.check_entry) refuses a library entry unless the chosen template
  // renders its request exactly, so another template than the library's turns Create off rather than only warning.
  it("turns Create off when the template isn't the library's", () => {
    const off = /const off = ([\s\S]*?);\n/.exec(page)?.[1] ?? "";
    expect(off).toMatch(/source === "library" && lib\.data && tKey !== libKey\s*\?/);
  });
});
