// @vitest-environment jsdom
// pack-argus-assay-ed6d25ae87: when choices load fails, a Cancel button must appear so the user
// can exit the error state and return to the normal view without reloading.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

// Mock all dependencies before importing ProjectsPage
vi.mock("@/components/MintProvider", () => ({
  useMint: () => ({
    health: { capabilities: { author_catalogue: true } },
    hasToken: true,
    error: null,
    refresh: async () => {},
  }),
}));

// useLoad factory that returns error for the second call (choices)
vi.mock("@/components/bits", () => {
  let callCount = 0;
  return {
    CatalogueBadge: () => null,
    DocLink: () => null,
    PageTitle: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useLoad: vi.fn((_fn: () => Promise<unknown>, _deps?: unknown[]) => {
      callCount++;
      if (callCount === 1) {
        return { data: { projects: [] as never[] }, error: null, reload: () => {} };
      }
      return { data: null, error: "frames unavailable", reload: () => {} };
    }),
  };
});

vi.mock("@/lib/api", () => ({
  getFrames: () => Promise.reject(new Error("frames unavailable")),
  getProjects: () => Promise.resolve({ projects: [] }),
  getTemplates: () => Promise.reject(new Error("templates unavailable")),
}));

vi.mock("@/lib/demo", () => ({ staticDemo: () => false }));

vi.mock("@/lib/token", () => ({
  onTokenChange: () => () => {},
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import ProjectsPage from "./page";

describe("ProjectsPage error recovery", () => {
  it("shows a Cancel button next to the error when choices load fails", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);

    await act(async () => {
      root!.render(<ProjectsPage />);
    });

    // The page should show the list (empty projects) and the "New project" button
    expect(el.textContent).toContain("New project");

    // Click "New project" to enter adding mode
    const newProjectBtn = el.querySelector("button");
    expect(newProjectBtn).not.toBeNull();
    await act(async () => {
      (newProjectBtn as HTMLButtonElement).click();
    });

    // Wait for React to re-render
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    // There should now be a Cancel button visible (the fix for pack-argus-assay-ed6d25ae87)
    const buttons = el.querySelectorAll("button");
    const cancelBtn = Array.from(buttons).find((b) => b.textContent?.includes("Cancel"));
    expect(cancelBtn).not.toBeNull();
    expect(cancelBtn!.textContent).toBe("Cancel");
  });
});
