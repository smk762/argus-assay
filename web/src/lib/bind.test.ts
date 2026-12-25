// pack-argus-assay-e5e68742ce: `npm start` on the host listens on loopback. The image opts into every interface.
// pack-argus-assay-6b6d785ad2: the example says localhost is the viewer's machine.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../..", import.meta.url));

describe("where the review UI listens", () => {
  it("binds the host to loopback unless ASSAY_BIND says otherwise", () => {
    const pkg = JSON.parse(readFileSync(`${root}/web/package.json`, "utf8")) as { scripts: { start: string } };
    expect(pkg.scripts.start).toBe("next start -H ${ASSAY_BIND:-127.0.0.1}");
    expect(pkg.scripts.start).not.toContain("0.0.0.0");
    expect(readFileSync(`${root}/Dockerfile`, "utf8")).toMatch(/^ENV ASSAY_BIND=0\.0\.0\.0$/m);
  });

  it("says a LAN browser does not reach a localhost mint URL", () => {
    const example = readFileSync(`${root}/.env.example`, "utf8");
    expect(example).toMatch(/localhost is the viewer's own machine/);
    expect(example).toMatch(/NEXT_PUBLIC_MINT_URL=\/mint/);
  });
});
