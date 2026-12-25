// pack-argus-assay-0a336b74be: a cleared or half-typed seed must not be sent as JSON null.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

describe("the new-draft seed", () => {
  it("submits only a whole number", () => {
    const page = readFileSync(fileURLToPath(new URL("../app/new/page.tsx", import.meta.url)), "utf8");
    const asset = readFileSync(fileURLToPath(new URL("./asset.ts", import.meta.url)), "utf8");
    expect(page).not.toMatch(/setSeed\(Number\(/);
    const src = asset.match(/export function draftSeed\(raw: string\): number \| null \{[\s\S]*?\n\}/);
    expect(src, "draftSeed").not.toBeNull();
    const js = src![0].replace(/^export /m, "").replace(/:\s*string/g, "").replace(/:\s*number\s*\|\s*null/g, "");
    const draftSeed = new Function(`${js}; return draftSeed;`)() as (raw: string) => number | null;
    expect(draftSeed("0")).toBe(0);
    expect(draftSeed("8461")).toBe(8461);
    for (const raw of ["", "-", "e", "1e2", "1.5", "-1", "00", " 3"]) expect(draftSeed(raw), raw).toBeNull();
    expect(page).toMatch(/draftSeed\(seed\)/);
  });
});
