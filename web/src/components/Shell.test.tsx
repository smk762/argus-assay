// @vitest-environment jsdom
// #110, found by Bombadil (noUncaughtExceptions): a docs page was left by a client navigation, so Back rendered
// its article on the client, and the static demo's Trusted Types refused that innerHTML with an uncaught TypeError.
// Every way out of a docs page in the shell is now a full page load, as the way in already was.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pathname = vi.hoisted(() => ({ value: "/" }));

vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));
// A <Link> is a client navigation: marked, so the test can tell it from a plain <a>.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} data-client-navigation="" {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("./MintProvider", () => ({ useMint: () => ({ health: null, error: null, hasToken: false }) }));
vi.mock("./ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("./TokenDialog", () => ({ TokenButton: () => null }));

import { Shell } from "./Shell";

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

function headerLinks(path: string): HTMLAnchorElement[] {
  pathname.value = path;
  const el = document.createElement("div");
  root = createRoot(el);
  act(() => root!.render(<Shell>page</Shell>));
  return Array.from(el.querySelectorAll<HTMLAnchorElement>("header a")).filter((a) => a.getAttribute("href")!.startsWith("/"));
}

describe("Shell", () => {
  it("leaves a docs page by full page loads", () => {
    for (const path of ["/docs", "/docs/customise"]) {
      const links = headerLinks(path);
      expect(links.map((a) => a.textContent)).toEqual(["Argus Assay", "Review queue", "New draft", "Library", "Catalogue", "Samples", "Projects", "Docs"]);
      expect(links.filter((a) => a.hasAttribute("data-client-navigation")).map((a) => a.textContent), path).toEqual([]);
      act(() => root?.unmount());
      root = null;
    }
  });

  it("navigates on the client everywhere else, and reaches the docs by a full page load", () => {
    const links = headerLinks("/catalogue");
    expect(links.filter((a) => !a.hasAttribute("data-client-navigation")).map((a) => a.textContent)).toEqual(["Docs"]);
  });
});
