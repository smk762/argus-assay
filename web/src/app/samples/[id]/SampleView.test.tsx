// @vitest-environment jsdom
// pack-argus-assay-7cbb400c2b: Prev and Next change the id under a mounted page; until the next job loads, the last
// job's title, items and images must not show as if they were the next job's.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = join(__dirname, "..", "..", "..", "..", "..", "fixture");
const read = (rel: string) => JSON.parse(readFileSync(join(FIXTURE, rel), "utf8"));
const A = (read("samples.json") as { items: { id: string }[] }).items[0].id;
const B = "0000000000000000"; // a job whose first poll fails
const nav = vi.hoisted(() => ({ id: "" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: nav.id }),
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => `/samples/${nav.id}`,
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getSample: async (id: string) => {
    if (id === B) throw new Error("argus-mint is unreachable");
    return read(`samples/${id}.json`);
  },
  getSamples: async () => read("samples.json"),
  sampleImage: (id: string, n: number, which: string) => `/img/${id}/${n}/${which}`,
}));

const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

describe("stepping to another sample job", () => {
  it("doesn't show the last job's samples as the next job's", async () => {
    const { default: SampleView } = await import("./SampleView");
    const el = document.createElement("div");
    const root = createRoot(el);
    nav.id = A;
    await act(async () => root.render(<SampleView />));
    await settle();
    expect(el.textContent).toMatch(/Samples of/);
    expect(el.querySelector("img")?.getAttribute("src")).toMatch(new RegExp(`^/img/${A}/`));
    nav.id = B;
    await act(async () => root.render(<SampleView />));
    await settle();
    expect(el.textContent).not.toMatch(/Samples of/);
    expect(el.querySelector(`img[src^="/img/${A}/"]`)).toBeNull();
    expect(el.textContent).toContain("argus-mint is unreachable");
    act(() => root.unmount());
  });
});
