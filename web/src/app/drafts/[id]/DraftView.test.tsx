// @vitest-environment jsdom
// pack-argus-assay-810c270f2d: Prev and Next change the id under a mounted page; what one draft's page held (a review's
// result, the unframed view, the editor) must not carry over to the next draft.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import type { DraftDetail } from "@/lib/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = join(__dirname, "..", "..", "..", "..", "..", "fixture");
const read = (rel: string) => JSON.parse(readFileSync(join(FIXTURE, rel), "utf8"));
// Lantern Keeper, then Owl Scholar, by name: a re-record gives every draft a new id.
const idOf = (name: string): string => {
  const d = (read("drafts.json") as { items: { id: string; name: string }[] }).items.find((i) => i.name === name);
  if (!d) throw new Error(`no draft named ${name} in the fixture`);
  return d.id;
};
const A = idOf("Lantern Keeper");
const B = idOf("Owl Scholar");
const nav = vi.hoisted(() => ({ id: "" }));
const mockApi = vi.hoisted(() => ({
  getDraft: vi.fn<(id: string) => Promise<DraftDetail>>(),
  moderatorReview: vi.fn<(id: string, approve: boolean, by: string, note: string, imageSha256?: string) => Promise<DraftDetail>>(),
  ownerChallenge: vi.fn<(id: string, approve: boolean) => Promise<{ message: string; nonce: string; expires_at: string }>>(),
  ownerReview: vi.fn<(id: string, approve: boolean, message: string, signature: string, note: string) => Promise<DraftDetail>>(),
  ownerEditChallenge: vi.fn<(id: string, edit: Record<string, unknown>) => Promise<{ message: string; nonce: string; expires_at: string }>>(),
  ownerEdit: vi.fn<(id: string, edit: Record<string, unknown>, message: string, signature: string) => Promise<DraftDetail>>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: nav.id }),
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => `/drafts/${nav.id}`,
}));
const mint = vi.hoisted(() => ({ health: { capabilities: {} as Record<string, boolean> }, hasToken: false }));
vi.mock("@/components/MintProvider", () => ({ useMint: () => mint }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getDraft: (id: string) => (mockApi.getDraft.getMockImplementation() ? mockApi.getDraft(id) : Promise.resolve(read(`drafts/${id}.json`))),
  getDrafts: async () => read("drafts.json"),
  getFrames: async () => read("frames.json"),
  draftImage: (id: string, which: string, version = "") => `/img/${id}/${which}${version ? `?v=${version.slice(0, 16)}` : ""}`,
  frameLayout: async () => ({ width: 1, height: 1, slots: {} }),
  frameFont: () => "font.ttf",
  frameOverlay: () => "overlay.png",
  moderatorReview: (...args: [string, boolean, string, string, string?]) => mockApi.moderatorReview(...args),
  ownerChallenge: (...args: [string, boolean]) => (mockApi.ownerChallenge.getMockImplementation() ? mockApi.ownerChallenge(...args) : Promise.reject(new Error("ownerChallenge not mocked"))),
  ownerReview: (...args: [string, boolean, string, string, string]) => mockApi.ownerReview(...args),
  ownerEditChallenge: (...args: [string, Record<string, unknown>]) => mockApi.ownerEditChallenge(...args),
  ownerEdit: (...args: [string, Record<string, unknown>, string, string]) => mockApi.ownerEdit(...args),
  // argus-mint's answer to a publish: the same draft, published. The record is a published fixture draft's.
  publishDraft: async (id: string) => ({ ...read(`drafts/${id}.json`), status: "published", published: read(`drafts/${idOf("Brass Butler")}.json`).published }),
}));

afterEach(() => {
  mockApi.getDraft.mockReset();
  mockApi.moderatorReview.mockReset();
  mockApi.ownerChallenge.mockReset();
  mockApi.ownerReview.mockReset();
  mockApi.ownerEditChallenge.mockReset();
  mockApi.ownerEdit.mockReset();
  mint.health = { capabilities: {} };
  mint.hasToken = false;
});

const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

describe("stepping to another draft", () => {
  it("starts the next draft's page fresh", async () => {
    const { default: DraftView } = await import("./DraftView");
    const el = document.createElement("div");
    const root = createRoot(el);
    nav.id = A;
    await act(async () => root.render(<DraftView />));
    await settle();
    const toggle = () => [...el.querySelectorAll("button")].find((b) => /Show the (unframed render|card)/.test(b.textContent ?? ""))!;
    expect(toggle(), "draft A's art toggle").toBeDefined();
    await act(async () => toggle().click());
    expect(el.querySelector("img")?.getAttribute("src")).toMatch(new RegExp(`^/img/${A}/art`));
    nav.id = B;
    await act(async () => root.render(<DraftView />));
    await settle();
    expect(el.querySelector("img")?.getAttribute("src")).toMatch(new RegExp(`^/img/${B}/image`));
    expect(toggle().textContent).toMatch(/Show the unframed render/);
    act(() => root.unmount());
  });
});

// #110: Publish stays on the page beside an open card editor. A draft published then kept the editor, with every
// field and Bake enabled on a card that can no longer change (bombadil/spec.ts publishedDraftIsReadOnly).
describe("publishing with the card editor open", () => {
  it("closes the editor: a published draft has no enabled field, Customise or Bake", async () => {
    const { default: DraftView } = await import("./DraftView");
    mint.health = { capabilities: { edit_text: true, publish: true } };
    mint.hasToken = true;
    const el = document.createElement("div");
    const root = createRoot(el);
    nav.id = idOf("Salvage Walker"); // approved, framed
    await act(async () => root.render(<DraftView />));
    await settle();
    const button = (label: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
    const fields = () => [...el.querySelectorAll<HTMLInputElement>("input, textarea, select")].filter((f) => !f.disabled);
    await act(async () => button("Customise card")!.click());
    expect(fields().length, "the open editor's fields").toBeGreaterThan(0);
    expect(button("Pin and sign"), "Publish beside the open editor").toBeDefined();
    await act(async () => button("Pin and sign")!.click());
    await settle();
    expect(el.querySelector("[data-status]")?.getAttribute("data-status")).toBe("published");
    expect(fields().map((f) => f.tagName)).toEqual([]);
    expect(["Customise card", "Plain style", "Bake as demo owner", "Sign with wallet and bake"].filter((label) => button(label))).toEqual([]);
    act(() => root.unmount());
    mint.health = { capabilities: {} };
    mint.hasToken = false;
  });
});

// #127: ModeratorPanel sends the shown image_sha256, and on a 409 shows mint's message and reloads the draft without resending.
describe("moderator review on a redrawn card (409)", () => {
  it("passes the shown image_sha256, shows mint's 409 message, reloads the draft, and never resends automatically", async () => {
    const { default: DraftView } = await import("./DraftView");
    const pendingId = idOf("Steel Tinker");
    const initial = read(`drafts/${pendingId}.json`) as DraftDetail;
    const redrawnSha = "f".repeat(64);
    const redrawn: DraftDetail = {
      ...initial,
      draft: { ...initial.draft, image_sha256: redrawnSha },
    };
    let loads = 0;
    mockApi.getDraft.mockImplementation(async () => (++loads === 1 ? initial : redrawn));
    const conflictMsg = "the card was redrawn since that image was shown: look at the new one and decide again";
    mockApi.moderatorReview
      .mockRejectedValueOnce(new ApiError(conflictMsg, 409))
      .mockResolvedValueOnce({ ...redrawn, awaiting: ["owner"] });

    mint.health = { capabilities: { moderate: true } };
    mint.hasToken = true;
    nav.id = pendingId;

    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<DraftView />));
    await settle();

    const byInput = el.querySelector<HTMLInputElement>('input[placeholder="Your name or id"]')!;
    const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setNativeValue.call(byInput, "mod-1");
      byInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const approveBtn = () => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Approve image")!;
    await act(async () => approveBtn().click());
    await settle();

    // Sent once with the initial image's sha256; never resent on 409.
    expect(mockApi.moderatorReview).toHaveBeenCalledTimes(1);
    expect(mockApi.moderatorReview).toHaveBeenCalledWith(pendingId, true, "mod-1", "", initial.draft.image_sha256);
    expect(el.textContent).toContain(conflictMsg);
    expect(loads).toBe(2);
    expect(el.querySelector("img")?.getAttribute("src")).toBe(`/img/${pendingId}/image?v=${redrawnSha.slice(0, 16)}`);

    // Clicking Approve again after viewing the reloaded image sends the new image_sha256.
    await act(async () => approveBtn().click());
    await settle();
    expect(mockApi.moderatorReview).toHaveBeenCalledTimes(2);
    expect(mockApi.moderatorReview).toHaveBeenLastCalledWith(pendingId, true, "mod-1", "", redrawnSha);
    act(() => root.unmount());
  });

  // pack-argus-assay-92ee521da7: editing the card after a moderator 409 clears the stale conflict notice.
  it("clears the stale moderator conflict notice after a card edit", async () => {
    const { default: DraftView } = await import("./DraftView");
    const pendingId = idOf("Steel Tinker");
    const initial = read(`drafts/${pendingId}.json`) as DraftDetail;
    const afterConflict: DraftDetail = { ...initial, awaiting: ["owner"] };
    const edited: DraftDetail = {
      ...initial,
      awaiting: ["moderator", "owner"],
      draft: { ...initial.draft, name: "Steel Tinker II", image_sha256: "b".repeat(64) },
    };
    let loads = 0;
    mockApi.getDraft.mockImplementation(async () => (++loads === 1 ? initial : afterConflict));
    const conflictMsg = "the card was redrawn since that image was shown: look at the new one and decide again";
    mockApi.moderatorReview.mockRejectedValueOnce(new ApiError(conflictMsg, 409));
    mockApi.ownerEditChallenge.mockResolvedValue({ message: "edit-challenge", nonce: "n", expires_at: "2026-12-31T00:00:00Z" });
    mockApi.ownerEdit.mockResolvedValue(edited);

    mint.health = { capabilities: { moderate: true, edit_text: true }, mock: true } as typeof mint.health;
    mint.hasToken = true;
    nav.id = pendingId;

    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<DraftView />));
    await settle();

    const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const byInput = el.querySelector<HTMLInputElement>('input[placeholder="Your name or id"]')!;
    await act(async () => {
      setNativeValue.call(byInput, "mod-1");
      byInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const button = (label: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
    await act(async () => button("Approve image")!.click());
    await settle();

    expect(el.textContent).toContain(conflictMsg);
    expect(button("Approve image")).toBeUndefined();

    await act(async () => button("Customise card")!.click());
    await settle();
    const nameInput = [...el.querySelectorAll<HTMLInputElement>("input")].find((i) => i.value === initial.draft.name)!;
    expect(nameInput, "card name input").toBeDefined();
    await act(async () => {
      setNativeValue.call(nameInput, "Steel Tinker II");
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("Bake as demo owner")!.click());
    await settle();

    expect(mockApi.ownerEdit).toHaveBeenCalledTimes(1);
    expect(button("Approve image"), "moderator panel reappears for the edited image").toBeDefined();
    expect(el.textContent).not.toContain(conflictMsg);
    act(() => root.unmount());
  });
});

// pack-argus-assay-dbf4406401: the owner signs only a challenge that names the image on screen.
describe("owner review bound to the shown image", () => {
  it("refuses to sign a challenge for a different image, reloads the draft, and does not send a review", async () => {
    const { default: DraftView } = await import("./DraftView");
    const pendingId = idOf("Library Pick");
    const initial = read(`drafts/${pendingId}.json`) as DraftDetail;
    const redrawnSha = "e".repeat(64);
    const redrawn: DraftDetail = { ...initial, draft: { ...initial.draft, image_sha256: redrawnSha } };
    let loads = 0;
    mockApi.getDraft.mockImplementation(async () => (++loads === 1 ? initial : redrawn));
    mockApi.ownerChallenge.mockResolvedValue({
      message: `localhost wants you to sign in\nResources:\n- urn:argus-mint:draft:${pendingId}\n- urn:sha256:${redrawnSha}`,
      nonce: "n",
      expires_at: "2026-12-29T00:00:00Z",
    });

    mint.health = { capabilities: { owner_review: true }, mock: true } as typeof mint.health;
    nav.id = pendingId;
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<DraftView />));
    await settle();

    const approveBtn = () => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Approve as demo owner")!;
    expect(approveBtn(), "demo owner approve").toBeDefined();
    await act(async () => approveBtn().click());
    await settle();

    expect(mockApi.ownerReview).not.toHaveBeenCalled();
    expect(el.textContent).toContain("the card was redrawn since that image was shown");
    expect(loads).toBe(2);
    expect(el.querySelector("img")?.getAttribute("src")).toBe(`/img/${pendingId}/image?v=${redrawnSha.slice(0, 16)}`);
    act(() => root.unmount());
    mint.health = { capabilities: {} };
  });
});
