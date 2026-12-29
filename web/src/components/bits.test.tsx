// @vitest-environment jsdom
// pack-argus-assay-f954fe57cd: useLoad never shows one item's data for another. A review page that moves
// from draft A to draft B must not show A's content while its actions act on B, nor next to B's error.
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useLoad } from "./bits";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Seen = { data: string | null; error: string | null };
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

/** Mount a probe whose load for `id` resolves or rejects only when the test says so. */
function probe() {
  const pending = new Map<string, { resolve: (v: string) => void; reject: (e: Error) => void }>();
  const seen: Seen[] = [];
  let reload = () => {};
  function Probe({ id }: { id: string }) {
    const loaded = useLoad(() => new Promise<string>((resolve, reject) => pending.set(id, { resolve, reject })), [id]);
    const { data, error } = loaded;
    reload = loaded.reload;
    seen.push({ data, error });
    return null;
  }
  const el = document.createElement("div");
  root = createRoot(el);
  return {
    seen,
    last: () => seen[seen.length - 1],
    show: (id: string) => act(() => root!.render(<Probe id={id} />)),
    reload: () => act(() => reload()),
    resolve: async (id: string, v: string) => act(async () => pending.get(id)!.resolve(v)),
    reject: async (id: string, e: string) => act(async () => pending.get(id)!.reject(new Error(e))),
  };
}

describe("useLoad", () => {
  it("shows nothing of A once the page is for B, until B arrives", async () => {
    const p = probe();
    p.show("A");
    await p.resolve("A", "draft A");
    expect(p.last()).toEqual({ data: "draft A", error: null });
    const before = p.seen.length;
    p.show("B");
    // Every render for B, from the first, is free of A's data.
    expect(p.seen.slice(before).every((s) => s.data !== "draft A")).toBe(true);
    expect(p.last()).toEqual({ data: null, error: null });
    await p.resolve("B", "draft B");
    expect(p.last()).toEqual({ data: "draft B", error: null });
  });

  it("never shows A's data next to B's error", async () => {
    const p = probe();
    p.show("A");
    await p.resolve("A", "draft A");
    p.show("B");
    await p.reject("B", "no draft B");
    expect(p.last()).toEqual({ data: null, error: "no draft B" });
  });

  it("keeps A's data when a reload of A fails, so a poll keeps going", async () => {
    const p = probe();
    p.show("A");
    await p.resolve("A", "draft A");
    p.reload();
    await p.reject("A", "dropped");
    expect(p.last()).toEqual({ data: "draft A", error: "dropped" });
    p.reload();
    await p.resolve("A", "draft A again");
    expect(p.last()).toEqual({ data: "draft A again", error: null });
  });

  it("ignores a late answer for A after the page moved to B", async () => {
    const p = probe();
    p.show("A");
    p.show("B");
    await p.resolve("A", "draft A");
    expect(p.last().data).toBeNull();
  });

  // pack-argus-assay-d128e1e61f: reload keeps its identity across renders so poll intervals do not reset and starve.
  it("returns a stable reload reference across re-renders", async () => {
    const reloads: Array<() => void> = [];
    function StableProbe({ n }: { n: number }) {
      const { reload } = useLoad(() => Promise.resolve(n), []);
      reloads.push(reload);
      return null;
    }
    const el = document.createElement("div");
    root = createRoot(el);
    await act(async () => root!.render(<StableProbe n={1} />));
    await act(async () => root!.render(<StableProbe n={2} />));
    await act(async () => root!.render(<StableProbe n={3} />));
    expect(reloads.length).toBeGreaterThanOrEqual(3);
    expect(Object.is(reloads[0], reloads[reloads.length - 1])).toBe(true);
  });

  it("keeps polling on schedule when the component re-renders faster than the interval", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      function PollProbe({ tick }: { tick: number }) {
        const { reload } = useLoad(() => {
          calls += 1;
          return Promise.resolve(tick);
        }, []);
        useEffect(() => {
          const t = setInterval(reload, 3000);
          return () => clearInterval(t);
        }, [reload]);
        return null;
      }
      const el = document.createElement("div");
      root = createRoot(el);
      await act(async () => root!.render(<PollProbe tick={0} />));
      expect(calls).toBe(1);
      await act(async () => {
        vi.advanceTimersByTime(1000);
        root!.render(<PollProbe tick={1} />);
      });
      await act(async () => {
        vi.advanceTimersByTime(1000);
        root!.render(<PollProbe tick={2} />);
      });
      await act(async () => {
        vi.advanceTimersByTime(1000);
        root!.render(<PollProbe tick={3} />);
      });
      expect(calls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  // pack-argus-assay-b440237ba3: a poll while the last request is still out must not drop that answer.
  it("keeps a slow answer that arrives after a poll asked to reload", async () => {
    const pending: Array<{ resolve: (v: string) => void }> = [];
    const seen: Seen[] = [];
    let reload = () => {};
    function SlowProbe() {
      const loaded = useLoad(
        () =>
          new Promise<string>((resolve) => {
            pending.push({ resolve });
          }),
        [],
      );
      reload = loaded.reload;
      seen.push({ data: loaded.data, error: loaded.error });
      return null;
    }
    const el = document.createElement("div");
    root = createRoot(el);
    await act(async () => root!.render(<SlowProbe />));
    expect(pending).toHaveLength(1);
    await act(async () => reload());
    expect(pending).toHaveLength(1);
    await act(async () => pending[0].resolve("slow job"));
    expect(seen[seen.length - 1]).toEqual({ data: "slow job", error: null });
    expect(pending).toHaveLength(2);
    await act(async () => pending[1].resolve("slow job again"));
    expect(seen[seen.length - 1]).toEqual({ data: "slow job again", error: null });
  });
});
