import { describe, expect, it } from "vitest";

import { defaultAsset } from "./asset";

// pack-argus-assay-e5db794e6c: distinct names must not collapse onto one default asset key.
describe("the default asset key", () => {
  it("is the name as a slug, then the seed", () => {
    expect(defaultAsset("  Ember Knight ", 42)).toBe("ember-knight-42");
    expect(defaultAsset("Ember-Knight!", 42)).toBe("ember-knight-42");
  });

  it("keeps letters in every script, so distinct names get distinct keys", () => {
    expect(defaultAsset("李白", 7)).toBe("李白-7");
    expect(defaultAsset("杜甫", 7)).toBe("杜甫-7");
    expect(defaultAsset("Zoë", 7)).not.toBe(defaultAsset("Zo", 7));
    expect(defaultAsset("Zoë", 7)).toBe("zoë-7");
  });

  it("gets a random slug when the name has no letter or digit", () => {
    expect(defaultAsset("!!!", 7, () => "card-abcd")).toBe("card-abcd-7");
    expect(defaultAsset("…", 7)).toMatch(/^card-[0-9a-f]{8}-7$/);
  });
});
