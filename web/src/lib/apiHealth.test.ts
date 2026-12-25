// pack-argus-assay-4cae5e306c: a write re-reads /health, so a capability that turned off is refused.
/** A write must read `/health` again. A memo from an earlier read, or a failed refresh, must not authorise it. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { CapabilityRefused, createDraft, getHealth, resetHealthMemo } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  resetHealthMemo();
});

describe("requireCapability", () => {
  it("re-reads /health on each write", async () => {
    let allow = true;
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      seen.push(`${init?.method ?? "GET"} ${url}`);
      if (String(url).endsWith("/health")) return Response.json({ capabilities: { create_drafts: allow } });
      return Response.json({ id: "draft-1" });
    });
    await getHealth();
    allow = false;
    await expect(createDraft({ template: { id: "t", version: 1 }, asset: "a", name: "n", to: `0x${"0".repeat(40)}` })).rejects.toBeInstanceOf(CapabilityRefused);
    expect(seen.filter((line) => line.startsWith("POST"))).toEqual([]);
    expect(seen.filter((line) => line.includes("/health"))).toHaveLength(2);
  });

  it("re-reads /health on each write, so an earlier memo cannot authorise the next", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (String(url).endsWith("/health")) {
        const create_drafts = fetch.mock.calls.filter((call) => String(call[0]).endsWith("/health")).length < 2;
        return new Response(JSON.stringify({ capabilities: { create_drafts } }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo();
    const body = { name: "x", to: `0x${"0".repeat(40)}`, template: { id: "t", version: 1 } };
    await createDraft(body);
    await expect(createDraft(body)).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch.mock.calls.filter((call) => String(call[0]).includes("/drafts"))).toHaveLength(1);
  });
});
