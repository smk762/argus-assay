// @vitest-environment jsdom
// pack-argus-assay-97f3cd2e6c: after a step starts, the Run button stays off until argus-mint's refreshed view
// arrives, so the same step can't be started twice.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { setToken } from "@/lib/token";
import type { Candidate, IdentityTrainingView, ProjectFile } from "@/lib/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = join(__dirname, "..", "..", "..", "fixture", "projects", "example-teasers", "training", "keeper-v1.json");
const before = JSON.parse(readFileSync(FIXTURE, "utf8")) as IdentityTrainingView;
const after: IdentityTrainingView = { ...before, steps: { ...before.steps, candidates: "running" } };

const makeCandidate = (n: number, sha = String(n).padStart(64, "a")): Candidate =>
  ({
    n,
    seed: 1000 + n,
    sha256: sha,
    request: { width: 512, height: 512 },
  }) as unknown as Candidate;

const withCandidates = (candidates: Candidate[]): IdentityTrainingView =>
  ({
    ...before,
    record: {
      identity: "keeper",
      identity_version: 1,
      identity_hash: "0x1234",
      metric: "identity",
      candidates,
    },
  }) as unknown as IdentityTrainingView;

const state = vi.hoisted(() => ({
  loads: [] as ((v: unknown) => void)[],
  moderate: true,
  starts: 0,
  hasToken: true,
  staticMode: false,
  fetchCandidate: vi.fn<(project: string, identity: string, version: number, n: number, signal?: AbortSignal) => Promise<string>>(),
}));

vi.mock("@/lib/demo", async (original) => ({
  ...(await original<typeof import("@/lib/demo")>()),
  staticDemo: () => state.staticMode,
}));
vi.mock("@/components/MintProvider", () => ({
  useMint: () => ({ health: { capabilities: { identity_training: true, moderate: state.moderate } }, hasToken: state.hasToken }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getTraining: () => new Promise((resolve) => state.loads.push(resolve)),
  startTrainingStep: async () => {
    state.starts++;
  },
  fetchTrainingCandidate: (...args: [string, string, number, number, AbortSignal?]) => state.fetchCandidate(...args),
  trainingCandidate: (_p: string, id: string, v: number, n: number) => `/tape/${id}-v${v}/${n}.png`,
}));

const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

afterEach(() => {
  state.loads = [];
  state.starts = 0;
  state.hasToken = true;
  state.moderate = true;
  state.staticMode = false;
  state.fetchCandidate.mockReset();
  setToken("");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("running a training step", () => {
  it("keeps Run off until argus-mint's next view arrives", async () => {
    const { TrainingPanel } = await import("./Training");
    const el = document.createElement("div");
    const root = createRoot(el);
    const file = { id: "keeper", version: 1, kind: "identity" } as ProjectFile;
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
    await act(async () => state.loads.shift()!(before));
    const run = () => [...el.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Run "))!;
    expect(run().disabled).toBe(false);
    await act(async () => run().click());
    expect(state.starts).toBe(1);
    expect(state.loads, "the reload is under way").toHaveLength(1);
    expect(run().disabled, "Run, while the reload is under way").toBe(true);
    await act(async () => state.loads.shift()!(after));
    expect(state.starts).toBe(1);
    act(() => root.unmount());
  });
});

describe("argus-mint's answer about the token", () => {
  const file = { id: "keeper", version: 1, kind: "identity" } as ProjectFile;
  const reject = (e: Error) => state.loads.shift()!(Promise.reject(e));

  it("takes the record away and stops polling once the token is refused, but keeps both through a dropped poll", async () => {
    vi.useFakeTimers();
    try {
      for (const status of [401, 403]) {
        const { TrainingPanel } = await import("./Training");
        const el = document.createElement("div");
        const root = createRoot(el);
        await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
        await act(async () => state.loads.shift()!(after));
        expect(el.querySelector("table")).not.toBeNull();

        await act(async () => vi.advanceTimersByTime(5000));
        await act(async () => reject(new Error("network down")));
        expect(el.textContent).toContain("network down");
        expect(el.querySelector("table"), "a dropped poll keeps the record").not.toBeNull();

        await act(async () => vi.advanceTimersByTime(5000));
        await act(async () => reject(new ApiError("a valid moderator token is required", status)));
        expect(el.textContent).toContain("a valid moderator token is required");
        expect(el.querySelector("table"), "a refusal takes it away").toBeNull();
        await act(async () => vi.advanceTimersByTime(20000));
        expect(state.loads, "no more polls").toHaveLength(0);
        act(() => root.unmount());
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a token may not help only where argus-mint takes no moderator writes", async () => {
    const { TrainingPanel } = await import("./Training");
    state.hasToken = false;
    for (const moderate of [true, false]) {
      state.moderate = moderate;
      const el = document.createElement("div");
      const root = createRoot(el);
      await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
      expect(el.textContent!.includes("no moderator token configured")).toBe(!moderate);
      act(() => root.unmount());
    }
  });
});

describe("training candidate thumbnails", () => {
  const file = { id: "keeper", version: 1, kind: "identity" } as ProjectFile;

  it("asks for no record without a token, then loads the record and its candidates once one is set", async () => {
    state.hasToken = false;
    state.fetchCandidate.mockImplementation(async (_p, _id, _v, n) => `blob:cand-${n}`);
    const { TrainingPanel } = await import("./Training");
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
    await settle();

    expect(el.textContent).toMatch(/set the moderator token \(key icon\) to see this identity's training/i);
    expect(state.loads, "no record asked for").toHaveLength(0);

    state.hasToken = true;
    await act(async () => {
      setToken("mod-tok");
      root.render(<TrainingPanel projectId="example-teasers" file={file} />);
    });
    await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1), makeCandidate(2)])));
    await settle();
    expect([...el.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(["blob:cand-1", "blob:cand-2"]);

    // The token is cleared: the record goes with it.
    state.hasToken = false;
    await act(async () => {
      setToken("");
      root.render(<TrainingPanel projectId="example-teasers" file={file} />);
    });
    await settle();
    expect(el.querySelectorAll("img, table")).toHaveLength(0);
    act(() => root.unmount());
  });

  it("shows the refused state on 401 or 403, revokes loaded URLs, and retries when a new token is set", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    for (const status of [401, 403]) {
      revoke.mockClear();
      state.fetchCandidate.mockReset();
      state.fetchCandidate
        .mockResolvedValueOnce("blob:cand-1")
        .mockRejectedValueOnce(new ApiError("bad token", status));
      const { TrainingPanel } = await import("./Training");
      const el = document.createElement("div");
      const root = createRoot(el);
      await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
      await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1), makeCandidate(2)])));
      await settle();

      expect(el.textContent).toMatch(/set the moderator token to see candidates/i);
      expect(el.querySelectorAll("img")).toHaveLength(0);
      expect(revoke).toHaveBeenCalledWith("blob:cand-1");

      state.fetchCandidate.mockImplementation(async (_p, _id, _v, n) => `blob:fresh-${n}`);
      await act(async () => setToken("new-good-tok"));
      expect(el.querySelector("table"), "the old token's record").toBeNull();
      await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1), makeCandidate(2)])));
      await settle();

      expect([...el.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(["blob:fresh-1", "blob:fresh-2"]);
      act(() => root.unmount());
    }
  });

  it("fetches lazily as each candidate nears the viewport", async () => {
    const observed = new Map<Element, IntersectionObserverCallback>();
    class FakeObserver {
      private readonly cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        observed.set(target, this.cb);
      }
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    state.fetchCandidate.mockImplementation(async (_p, _id, _v, n) => `blob:lazy-${n}`);

    const { TrainingPanel } = await import("./Training");
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
    await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1), makeCandidate(2), makeCandidate(3)])));
    await settle();

    expect(state.fetchCandidate).not.toHaveBeenCalled();
    const items = [...observed.entries()];
    expect(items).toHaveLength(3);

    await act(async () => {
      items[0][1]([{ isIntersecting: true, target: items[0][0] } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    await settle();
    expect(state.fetchCandidate.mock.calls.map((c) => c[3])).toEqual([1]);

    await act(async () => {
      items[2][1]([{ isIntersecting: true, target: items[2][0] } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    await settle();
    expect(state.fetchCandidate.mock.calls.map((c) => c[3])).toEqual([1, 3]);
    act(() => root.unmount());
  });

  it("revokes object URLs when a candidate changes, unmounts, or resolves after unmount", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let resolveLate!: (url: string) => void;
    state.fetchCandidate
      .mockResolvedValueOnce("blob:v1-1")
      .mockResolvedValueOnce("blob:v2-1")
      .mockImplementationOnce(() => new Promise((r) => (resolveLate = r)));

    const { TrainingPanel } = await import("./Training");
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
    await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1, "1".repeat(64))])));
    await settle();
    expect(el.querySelector("img")?.getAttribute("src")).toBe("blob:v1-1");
    expect(revoke).not.toHaveBeenCalled();

    // Candidate image changes (new sha256 on reload): old object URL is revoked.
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={{ ...file, version: 2 }} />));
    await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1, "2".repeat(64))])));
    await settle();
    expect(revoke).toHaveBeenCalledWith("blob:v1-1");
    expect(el.querySelector("img")?.getAttribute("src")).toBe("blob:v2-1");

    // Start a third candidate whose fetch stays in flight across unmount.
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={{ ...file, version: 3 }} />));
    await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1, "3".repeat(64))])));
    expect(revoke).toHaveBeenCalledWith("blob:v2-1");

    act(() => root.unmount());
    await act(async () => resolveLate("blob:late-after-unmount"));
    await settle();
    expect(revoke).toHaveBeenCalledWith("blob:late-after-unmount");
  });

  it("reads candidates directly from the tape in the static demo", async () => {
    state.staticMode = true;
    state.hasToken = false;
    const { TrainingPanel } = await import("./Training");
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<TrainingPanel projectId="example-teasers" file={file} />));
    await act(async () => state.loads.shift()!(withCandidates([makeCandidate(1), makeCandidate(2)])));
    await settle();

    expect(state.fetchCandidate).not.toHaveBeenCalled();
    expect([...el.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([
      "/tape/keeper-v1/1.png",
      "/tape/keeper-v1/2.png",
    ]);
    act(() => root.unmount());
  });
});
