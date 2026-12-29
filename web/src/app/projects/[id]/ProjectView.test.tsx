// @vitest-environment jsdom
// Without the moderator token argus-mint serves a reference to a real person as `{"provenance": {"kind": "consented"}}`:
// no file, no hash. The page must still render, and say that the rest is kept back.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ProjectDetail } from "@/lib/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = join(__dirname, "..", "..", "..", "..", "..", "fixture", "projects");
const recorded = (): ProjectDetail => JSON.parse(readFileSync(join(FIXTURE, "example-teasers.json"), "utf8"));
const served = vi.hoisted(() => ({ detail: null as unknown, fail: null as string | null }));
const tokenListeners = vi.hoisted(() => [] as Array<() => void>);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "example-teasers" }),
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/projects/example-teasers",
}));
const mint = vi.hoisted(() => ({ health: { capabilities: {} as Record<string, boolean> }, hasToken: false }));
vi.mock("@/components/MintProvider", () => ({ useMint: () => mint }));
vi.mock("@/components/Backgrounds", () => ({ BackgroundsSection: () => null }));
vi.mock("@/components/Training", () => ({ TrainingPanel: () => null }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getProject: async () => {
    if (served.fail) throw new Error(served.fail);
    return served.detail;
  },
  getFrames: async () => [],
  getTemplates: async () => [],
  getBackgrounds: async () => [],
  reviewProjectFile: async () => ({}),
}));
vi.mock("@/lib/token", () => ({
  onTokenChange: (fn: () => void) => {
    tokenListeners.push(fn);
    return () => {
      const i = tokenListeners.indexOf(fn);
      if (i >= 0) tokenListeners.splice(i, 1);
    };
  },
}));

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  served.fail = null;
  tokenListeners.length = 0;
  mint.health = { capabilities: {} };
  mint.hasToken = false;
});

async function page(references: unknown[]): Promise<string> {
  const detail = recorded();
  const identity = detail.files.find((f) => f.kind === "identity");
  if (!identity) throw new Error("no identity in the fixture");
  identity.doc = { ...identity.doc, references };
  served.detail = detail;
  const { default: ProjectView } = await import("./ProjectView");
  const el = document.createElement("div");
  root = createRoot(el);
  await act(async () => root?.render(<ProjectView />));
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  return el.textContent ?? "";
}

describe("an identity's references", () => {
  it("renders references argus-mint kept back, beside ones it served", async () => {
    const withheld = { provenance: { kind: "consented" } };
    const own = { file: "references/own.png", sha256: "ab".repeat(32), provenance: { kind: "synthetic", source: "a render", license: "own" } };
    const text = await page([withheld, own, withheld]);
    expect(text.match(/file, hash and release shown only to the moderator/g)).toHaveLength(2);
    expect(text).toContain("references/own.png");
  });

  it("shows a consented reference in full when argus-mint serves it", async () => {
    const text = await page([{ file: "references/a.png", sha256: "cd".repeat(32), provenance: { kind: "consented", source: "a shoot", license: "release", release_sha256: "ef".repeat(32) } }]);
    expect(text).toContain("references/a.png");
    expect(text).not.toContain("shown only to the moderator");
  });

  it("keeps a withheld reference's release out of the raw file dump", async () => {
    const release = "ef".repeat(32);
    const text = await page([{ provenance: { kind: "consented", release_sha256: release, source: "a shoot" } }]);
    expect(text).toContain("shown only to the moderator");
    expect(text).not.toContain(release);
    expect(text).not.toContain("a shoot");
  });
});

describe("a failed project reload", () => {
  it("keeps the loaded project on the page and shows the reload error", async () => {
    const detail = recorded();
    served.detail = detail;
    mint.health = { capabilities: { author_catalogue: true } };
    mint.hasToken = true;
    const { default: ProjectView } = await import("./ProjectView");
    const el = document.createElement("div");
    root = createRoot(el);
    await act(async () => root?.render(<ProjectView />));
    for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(el.textContent).toContain("Lantern Coast");

    served.fail = "mint dropped the reload";
    const name = el.querySelector<HTMLInputElement>('input[aria-label="Your name, recorded with the decision"]')!;
    const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setNativeValue.call(name, "mod-1");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const approve = [...el.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Approve") || b.textContent?.startsWith("Retire"));
    expect(approve, "a decision that reloads the project").toBeDefined();
    await act(async () => approve!.click());
    for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));

    expect(el.textContent).toContain("Lantern Coast");
    expect(el.textContent).toContain("mint dropped the reload");
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("mint dropped the reload");
  });
});
