// @vitest-environment jsdom
/**
 * Behavioral checks for the frame preview and numeric project editor fields:
 * - pack-argus-assay-739bb4aa5e: tests real component behavior rather than source-text regexes.
 * - pack-argus-assay-c306ed3087: clearing the preview mid-request revokes the late URL and re-enables Preview.
 * - pack-argus-assay-827b2cfe37: Num enforces min/max bounds via setCustomValidity and blocks invalid submits.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Choices } from "../components/ProjectEditors";
import type { ProjectDetail, ProjectFile } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = join(__dirname, "..", "..", "..", "fixture");
const read = (rel: string) => JSON.parse(readFileSync(join(FIXTURE, rel), "utf8"));

const previewFrame = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<string>>());
const saveProjectFile = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ file: {} })));

vi.mock("next/navigation", () => ({
  useParams: () => ({ kind: "frame", ref: ["card-green", "1"] }),
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/catalogue/frame/card-green/1",
}));
vi.mock("@/components/MintProvider", () => ({ useMint: () => ({ health: { capabilities: {} }, hasToken: false }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getTemplates: async () => read("templates.json"),
  getFrames: async () => read("frames.json"),
  getBios: async () => read("bios.json"),
  getDrafts: async () => read("drafts.json"),
  getSamples: async () => ({ items: [], total: 0 }),
  frameOverlay: () => "overlay.png",
  previewFrame,
  saveProjectFile,
}));

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function inputByLabel(container: HTMLElement, text: string): HTMLInputElement {
  const label = [...container.querySelectorAll("label")].find((l) => l.textContent?.trim() === text);
  if (!label) throw new Error(`no label ${text}`);
  const input = [...container.querySelectorAll<HTMLInputElement>("input")].find((el) => el.id === label.htmlFor);
  if (!input) throw new Error(`no input for label ${text}`);
  return input;
}

const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

let root: Root | null = null;
let revokeObjectURL: ReturnType<typeof vi.fn>;
const origRevoke = URL.revokeObjectURL;

beforeEach(() => {
  previewFrame.mockReset();
  saveProjectFile.mockClear();
  revokeObjectURL = vi.fn();
  URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL;
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  URL.revokeObjectURL = origRevoke;
});

describe("the frame preview", () => {
  it("revokes a preview that outlived the page", async () => {
    const req = deferred<string>();
    previewFrame.mockReturnValueOnce(req.promise);
    const { default: CatalogueView } = await import("../app/catalogue/[kind]/[...ref]/CatalogueView");
    const el = document.createElement("div");
    root = createRoot(el);
    await act(async () => root!.render(createElement(CatalogueView)));
    await flush();

    const preview = [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Preview")!;
    await act(async () => preview.click());
    expect(previewFrame).toHaveBeenCalledTimes(1);

    act(() => root!.unmount());
    root = null;

    await act(async () => {
      req.resolve("blob:unmounted");
      await req.promise;
    });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:unmounted");
  });

  it("revokes the late URL and re-enables Preview when cleared while a request is running", async () => {
    const req1 = deferred<string>();
    const req2 = deferred<string>();
    previewFrame.mockReturnValueOnce(req1.promise).mockReturnValueOnce(req2.promise);

    const { default: CatalogueView } = await import("../app/catalogue/[kind]/[...ref]/CatalogueView");
    const el = document.createElement("div");
    root = createRoot(el);
    await act(async () => root!.render(createElement(CatalogueView)));
    await flush();

    const preview = () => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Preview")!;
    await act(async () => preview().click());
    await act(async () => {
      req1.resolve("blob:first");
      await req1.promise;
    });
    await flush();
    expect(el.querySelector("img")?.getAttribute("src")).toBe("blob:first");

    // Start a second preview request, leaving it in flight.
    await act(async () => preview().click());
    expect(preview().disabled).toBe(true);

    // Clear the preview back to the bare overlay while the second request is still running.
    const clear = [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Show the bare overlay")!;
    await act(async () => clear.click());
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:first");
    expect(preview().disabled).toBe(false);

    // When the superseded request resolves, its blob URL is revoked and the button remains enabled.
    await act(async () => {
      req2.resolve("blob:second");
      await req2.promise;
    });
    await flush();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:second");
    expect(el.querySelector("img")?.getAttribute("src")).toBe("overlay.png");
    expect(preview().disabled).toBe(false);
  });
});

describe("a numeric project field", () => {
  async function mountSceneEditor() {
    const { FileEditor } = await import("../components/ProjectEditors");
    const file: ProjectFile = {
      kind: "scene",
      id: "lamp-room",
      version: 1,
      status: "draft",
      hash: "a".repeat(64),
      file: "scenes/lamp-room-v1.yaml",
      doc: {
        model: "sdxl/test",
        sampling: { sampler: "euler", scheduler: "normal", steps: 25, cfg: 6 },
        width: 1024,
        height: 1024,
        prompt: "A stormy lighthouse lamp room.",
        negative: "",
        backgrounds: 3,
        character_area: null,
        max_attempts: 4,
      },
    } as ProjectFile;
    const detail = { id: "example-teasers", files: [file] } as unknown as ProjectDetail;
    const choices: Choices = {
      frames: [],
      templates: [],
      backgrounds: [],
    };
    const el = document.createElement("div");
    root = createRoot(el);
    await act(async () =>
      root!.render(
        createElement(FileEditor, {
          projectId: "example-teasers",
          detail,
          kind: "scene",
          file,
          choices,
          disabled: null,
          onSaved: () => {},
          onCancel: () => {},
        }),
      ),
    );
    return { el, form: el.querySelector("form")! };
  }

  it("does not turn an empty box into 0, and restores the last finite value on blur", async () => {
    const { el, form } = await mountSceneEditor();
    const steps = inputByLabel(el, "Steps");
    expect(steps.value).toBe("25");

    await act(async () => setInputValue(steps, ""));
    expect(steps.value).toBe("");
    expect(form.checkValidity()).toBe(false);

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(saveProjectFile).not.toHaveBeenCalled();

    await act(async () => {
      steps.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(steps.value).toBe("25");
    expect(form.checkValidity()).toBe(true);
  });

  it("enforces min and max bounds and blocks saving out-of-range values", async () => {
    const { el, form } = await mountSceneEditor();
    const steps = inputByLabel(el, "Steps");
    const width = inputByLabel(el, "Width");
    const backgrounds = inputByLabel(el, "Backgrounds to render for review");

    for (const [input, bad] of [
      [steps, "0"],
      [width, "0"],
      [width, "99999"],
      [backgrounds, "500"],
    ] as const) {
      // pack-argus-assay-b3901faa35: restore valid values before each case so each bound is checked on its own.
      await act(async () => {
        setInputValue(steps, "25");
        setInputValue(width, "1024");
        setInputValue(backgrounds, "4");
      });
      expect(form.checkValidity(), `reset before ${input.id}=${bad}`).toBe(true);
      await act(async () => setInputValue(input, bad));
      await act(async () => {
        input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      expect(input.value, `${input.id}=${bad}`).toBe(bad);
      expect(input.checkValidity(), `${input.id}=${bad}`).toBe(false);
      expect(input.validationMessage, `${input.id}=${bad}`).not.toBe("");
      expect(form.checkValidity(), `${input.id}=${bad}`).toBe(false);
      await act(async () => {
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      expect(saveProjectFile, `${input.id}=${bad}`).not.toHaveBeenCalled();
    }

    await act(async () => {
      setInputValue(steps, "30");
      setInputValue(width, "1024");
      setInputValue(backgrounds, "4");
    });
    expect(form.checkValidity()).toBe(true);
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(saveProjectFile).toHaveBeenCalledTimes(1);
    const savedDoc = saveProjectFile.mock.calls[0][4] as { sampling: { steps: number }; width: number; backgrounds: number };
    expect(savedDoc.sampling.steps).toBe(30);
    expect(savedDoc.width).toBe(1024);
    expect(savedDoc.backgrounds).toBe(4);
  });
});
