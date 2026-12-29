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
const served = vi.hoisted(() => ({ detail: null as unknown }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "example-teasers" }),
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/projects/example-teasers",
}));
vi.mock("@/components/MintProvider", () => ({ useMint: () => ({ health: { capabilities: {} }, hasToken: false }) }));
vi.mock("@/components/Backgrounds", () => ({ BackgroundsSection: () => null }));
vi.mock("@/components/Training", () => ({ TrainingPanel: () => null }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getProject: async () => served.detail,
  getFrames: async () => [],
  getTemplates: async () => [],
  getBackgrounds: async () => [],
}));

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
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
