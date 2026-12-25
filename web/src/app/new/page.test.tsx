// @vitest-environment jsdom
// pack-argus-assay-e5db794e6c: with the asset field left empty, two cards whose names are in a non-Latin script must
// not get the same default asset key (one card per asset, ever).
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = join(__dirname, "..", "..", "..", "..", "fixture");
const read = (rel: string) => JSON.parse(readFileSync(join(FIXTURE, rel), "utf8"));
const recorded = read("health.json");
// Render only (no library), so the form needs nothing picked before it submits.
const health = { ...recorded, capabilities: { ...recorded.capabilities, library: false }, backends: { ...recorded.backends, darkroom: true } };
const createDraft = vi.hoisted(() => vi.fn(async () => ({ id: "made" })));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/new",
}));
vi.mock("@/components/MintProvider", () => ({ useMint: () => ({ health, hasToken: true }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getTemplates: async () => read("templates.json"),
  getFrames: async () => read("frames.json"),
  getBios: async () => read("bios.json"),
  getLibrary: async () => null,
  createDraft,
}));

const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("a new draft's default asset key", () => {
  it("differs for two names in a non-Latin script", async () => {
    const { default: NewDraft } = await import("./page");
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => root.render(<NewDraft />));
    await settle();
    const form = el.querySelector("form")!;
    expect(form, "the new draft form").not.toBeNull();
    const name = el.querySelector<HTMLInputElement>('input[maxlength="120"]')!;
    const assets: string[] = [];
    for (const n of ["李白", "杜甫"]) {
      await act(async () => type(name, n));
      await act(async () => {
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      await settle();
      assets.push((createDraft.mock.calls.at(-1) as unknown as [{ asset: string }])[0].asset);
    }
    expect(createDraft).toHaveBeenCalledTimes(2);
    expect(assets[0]).not.toBe(assets[1]);
    expect(assets[0]).toMatch(/^李白-\d+$/);
    act(() => root.unmount());
  });
});
