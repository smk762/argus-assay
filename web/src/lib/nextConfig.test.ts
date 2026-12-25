import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";
import { afterEach, describe, expect, it, vi } from "vitest";

// The live build's /mint proxy (ASSAY_MINT_PROXY) must outwait a draft: making one renders through darkroom and
// writes a bio, which takes longer than Next's 30 s default. Shorter, and the proxy hangs up while argus-mint
// keeps going, so the draft is made but the browser gets a 500 (argus-assay#4).
async function load(env: Record<string, string>, phase = PHASE_PRODUCTION_BUILD) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return (await import("../../next.config")).default(phase);
}

afterEach(() => vi.unstubAllEnvs());

describe("next.config", () => {
  it("gives the /mint proxy minutes, not Next's 30 s, to answer", async () => {
    const config = await load({ ASSAY_MINT_PROXY: "http://127.0.0.1:8108", NEXT_PUBLIC_MINT_URL: "/mint", ASSAY_STATIC: "" });
    expect(await config.rewrites!()).toEqual([{ source: "/mint/:path*", destination: "http://127.0.0.1:8108/:path*" }]);
    expect(config.experimental?.proxyTimeout).toBeGreaterThanOrEqual(5 * 60_000);
  });

  // pack-argus-assay-14e4a4d4d1: with the proxy on and the default URL baked in, the browser calls localhost:8108
  // and never the proxy, so the build refuses the pair rather than shipping a bundle that can't reach argus-mint.
  it("refuses the proxy unless the browser is pointed at /mint", async () => {
    await expect(load({ ASSAY_MINT_PROXY: "http://127.0.0.1:8108", NEXT_PUBLIC_MINT_URL: "http://localhost:8108", ASSAY_STATIC: "" })).rejects.toThrow(
      /NEXT_PUBLIC_MINT_URL=\/mint/,
    );
    // `next start` loads the config too, after the URL is baked in (README "From another machine on the LAN").
    await expect(load({ ASSAY_MINT_PROXY: "http://127.0.0.1:8108", ASSAY_STATIC: "" }, PHASE_PRODUCTION_SERVER)).resolves.toBeDefined();
  });

  it("has no proxy settings in the static demo", async () => {
    const config = await load({ ASSAY_STATIC: "1" });
    expect(config.output).toBe("export");
    expect(config.experimental).toBeUndefined();
  });
});
