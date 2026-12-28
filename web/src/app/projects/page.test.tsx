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

// Let the real useLoad run so the mock at @/lib/api drives the list and choices loads independently.
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getFrames: vi.fn(() => Promise.reject(new Error("frames unavailable"))),
  getProjects: vi.fn(() => Promise.resolve({ projects: [] })),
  getTemplates: vi.fn(() => Promise.reject(new Error("templates unavailable"))),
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
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    // The projects list should load cleanly with no error yet
    expect(el.textContent).toContain("No projects on this server.");
    expect(el.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(el.textContent).toContain("New project");

    // Click "New project" to enter adding mode
    const newProjectBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "New project");
    expect(newProjectBtn).toBeDefined();
    await act(async () => {
      newProjectBtn!.click();
    });

    // Wait for the choices load rejection and re-render
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    // Only the choices load failed; the projects list must still be intact
    expect(el.textContent).toContain("No projects on this server.");
    const alerts = el.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toContain("frames unavailable");

    // There should now be a Cancel button visible (the fix for pack-argus-assay-ed6d25ae87)
    const cancelBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Cancel");
    expect(cancelBtn).toBeDefined();

    // Clicking Cancel clears the error state and returns to the normal view
    await act(async () => {
      cancelBtn!.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(el.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(el.textContent).toContain("No projects on this server.");
    expect(Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Cancel")).toBeUndefined();
    expect(Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "New project")).toBeDefined();
  });
});
