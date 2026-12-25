import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  CapabilityRefused,
  checkTemplate,
  createDraft,
  decide,
  fetchTrainingCandidate,
  getProject,
  getProjects,
  getTraining,
  makeTeaserDraft,
  moderatorReview,
  readError,
  rerunIdentityCheck,
  resetHealthMemo,
  reviewBackground,
  ReviewedContentChanged,
  reviewProjectFile,
  saveProjectFile,
  startBackgrounds,
  startTrainingStep,
  trainingCandidate,
} from "./api";
import type { Health } from "./types";

const health = (caps: Partial<Health["capabilities"]>, wire_version?: string) =>
  ({
    ...(wire_version !== undefined ? { wire_version } : {}),
    capabilities: { create_drafts: false, moderate: false, owner_review: false, publish: false, write_bios: false, ...caps },
  }) as Health;

afterEach(() => {
  vi.unstubAllGlobals();
  resetHealthMemo();
});

describe("writes are gated on /health before they reach the wire", () => {
  it("refuses a moderator review the server won't take", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ moderate: false }));
    await expect(moderatorReview("abc", true, "me", "")).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("refuses a draft from the library where no library is served", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ create_drafts: true, library: false }));
    const draft = { template: { id: "t", version: 1 }, name: "A", to: "0x0", asset: "a", library: "007-x" };
    await expect(createDraft(draft)).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("sends an allowed write with the moderator token", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ status: "approved" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("sessionStorage", { getItem: () => "tok", setItem: () => {}, removeItem: () => {} });
    resetHealthMemo(health({ review_catalogue: true }));
    await decide("frame", "card-green", 1, "approve", "me");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/frames\/card-green\/1\/review$/);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toEqual({ decision: "approve", by: "me" });
  });
});

describe("moderatorReview binds to the shown image on wire 1.23+", () => {
  const sha = "a".repeat(64);
  it("sends image_sha256 when /health reports wire 1.23 or newer", async () => {
    for (const wire of ["1.23", "1.24", "2.0"]) {
      const fetch = vi.fn(async () => new Response(JSON.stringify({ status: "pending" }), { status: 200 }));
      vi.stubGlobal("fetch", fetch);
      vi.stubGlobal("sessionStorage", { getItem: () => "tok", setItem: () => {}, removeItem: () => {} });
      resetHealthMemo(health({ moderate: true }, wire));
      await moderatorReview("d1", true, "mod", "looks good", sha);
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toMatch(/\/drafts\/d1\/review$/);
      expect(JSON.parse(init.body as string), wire).toEqual({
        role: "moderator",
        approve: true,
        by: "mod",
        note: "looks good",
        image_sha256: sha,
      });
    }
  });

  it("leaves image_sha256 out on older mints so unknown-field 422s cannot break moderator reviews", async () => {
    for (const wire of ["1.22", "1.19", "1.9", undefined]) {
      const fetch = vi.fn(async () => new Response(JSON.stringify({ status: "pending" }), { status: 200 }));
      vi.stubGlobal("fetch", fetch);
      vi.stubGlobal("sessionStorage", { getItem: () => "tok", setItem: () => {}, removeItem: () => {} });
      resetHealthMemo(health({ moderate: true }, wire));
      await moderatorReview("d1", false, "mod", "wrong pose", sha);
      const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
      expect(JSON.parse(init.body as string), String(wire)).toEqual({
        role: "moderator",
        approve: false,
        by: "mod",
        note: "wrong pose",
      });
    }
  });
});

describe("teaser project writes are gated on author_catalogue", () => {
  it("sends neither a save nor a review where the server can't author, even with every other capability", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ moderate: true, review_catalogue: true, create_drafts: true, author_catalogue: false }));
    await expect(saveProjectFile("p", "line", "a", 1, { text: "x" })).rejects.toBeInstanceOf(CapabilityRefused);
    await expect(reviewProjectFile("p", "line", "a", 1, "approve", "me", "0xab")).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("saves {doc} with the moderator token, to the file's path", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ file: {}, checks: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("sessionStorage", { getItem: () => "tok", setItem: () => {}, removeItem: () => {} });
    resetHealthMemo(health({ author_catalogue: true }));
    await saveProjectFile("example-teasers", "scene", "lamp-room", 2, { prompt: "a lamp room" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/projects\/example-teasers\/files\/scene\/lamp-room\/2$/);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toEqual({ doc: { prompt: "a lamp room" } });
  });
  const project = (hash: string) => ({ id: "example-teasers", files: [{ kind: "teasers", id: "example-teasers", version: 1, hash }] });
  it("shows an approval refusal as argus-mint's message, word for word", async () => {
    const detail = "teasers link files that aren't approved: identity lamp v1, line every-boat v1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST" ? new Response(JSON.stringify({ detail }), { status: 409 }) : new Response(JSON.stringify(project("0xab")), { status: 200 }),
      ),
    );
    resetHealthMemo(health({ author_catalogue: true }));
    const refusal = reviewProjectFile("example-teasers", "teasers", "example-teasers", 1, "approve", "me", "0xab");
    await expect(refusal).rejects.toBeInstanceOf(ApiError);
    await expect(refusal).rejects.toMatchObject({ message: detail, status: 409 });
  });
});

// pack-argus-assay-e6d8598e49: a draft is saved in place, so a decision is for the content the reviewer was shown.
describe("a project file's review is for the content the reviewer saw", () => {
  const project = (hash: string) => ({ id: "p", files: [{ kind: "line", id: "a", version: 1, hash }] });
  const serve = (hash: string) => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      new Response(JSON.stringify(init?.method === "POST" ? { status: "approved" } : project(hash)), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ author_catalogue: true }));
    return fetch;
  };
  it("sends the decision when the file is still the one shown", async () => {
    const fetch = serve("0xab");
    await reviewProjectFile("p", "line", "a", 1, "approve", "me", "0xab");
    expect(fetch.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${new URL(url as string, "http://x").pathname}`)).toEqual([
      "GET /projects/p",
      "POST /projects/p/files/line/a/1/review",
    ]);
  });
  it("sends nothing when the file was saved again since the page loaded", async () => {
    const fetch = serve("0xcd");
    await expect(reviewProjectFile("p", "line", "a", 1, "approve", "me", "0xab")).rejects.toBeInstanceOf(ReviewedContentChanged);
    expect(fetch.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
  it("reads /projects and /projects/{id} with the moderator token when set, so wire 1.23 includes draft files", async () => {
    const projectBody = { id: "p", files: [{ kind: "line", id: "a", version: 1, status: "draft", hash: "0xab" }] };
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (init?.method === "POST") return new Response(JSON.stringify({ status: "approved" }), { status: 200 });
      // Wire 1.23: without the moderator token, draft projects and draft files are omitted.
      const body = auth === "Bearer tok" ? projectBody : { id: "p", files: [], projects: [] };
      return new Response(JSON.stringify("projects" in body ? body : { ...body, projects: [{ id: "p", title: "P", status: "draft" }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    expect((await getProjects()).projects).toEqual([]);
    expect(fetch.mock.calls[0]?.[1]).toBeUndefined();

    vi.stubGlobal("sessionStorage", { getItem: () => "tok", setItem: () => {}, removeItem: () => {} });
    resetHealthMemo(health({ author_catalogue: true }));
    expect((await getProjects()).projects).toHaveLength(1);
    expect((await getProject("p")).files).toHaveLength(1);
    await reviewProjectFile("p", "line", "a", 1, "approve", "me", "0xab");
    for (const [, init] of fetch.mock.calls.slice(1)) {
      expect(((init as RequestInit | undefined)?.headers as Record<string, string> | undefined)?.Authorization).toBe("Bearer tok");
    }
  });
});

describe("a teaser's layers are gated on their own capabilities", () => {
  const all = { moderate: true, author_catalogue: true, create_drafts: true, publish: true, review_catalogue: true, sample: true };
  it("sends none of them where the server says it can't, even with every other capability", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ ...all, backgrounds: false, teasers: false, identity_training: false, identity_check: false }));
    for (const write of [
      () => startBackgrounds("p", "lamp-room", 1),
      () => reviewBackground("p", "lamp-room-v1-01", "approve", "me", ""),
      () => makeTeaserDraft("p", "T1", "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"),
      () => startTrainingStep("p", "keeper", 1, "candidates"),
      () => rerunIdentityCheck("abc"),
    ])
      await expect(write()).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("needs moderate as well as identity_check to run the identity check again", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ identity_check: true, moderate: false }));
    await expect(rerunIdentityCheck("abc")).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("sends each with the moderator token, to argus-mint's path, with its body", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("sessionStorage", { getItem: () => "tok", setItem: () => {}, removeItem: () => {} });
    resetHealthMemo(health({ moderate: true, backgrounds: true, teasers: true, identity_training: true, identity_check: true }));
    await startBackgrounds("example-teasers", "lamp-room", 1);
    await reviewBackground("example-teasers", "lamp-room-v1-02", "reject", "me", "too busy");
    await makeTeaserDraft("example-teasers", "T1", "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC");
    await startTrainingStep("example-teasers", "keeper", 1, "select");
    await rerunIdentityCheck("3f9c0e1a2b4d5e6f");
    const sent = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [
      url.replace(/^.*?(\/(?:projects|drafts)\/)/, "$1"),
      JSON.parse(init.body as string),
      (init.headers as Record<string, string>).Authorization,
    ]);
    expect(sent).toEqual([
      ["/projects/example-teasers/scenes/lamp-room/1/backgrounds", {}, "Bearer tok"],
      ["/projects/example-teasers/backgrounds/lamp-room-v1-02/review", { decision: "reject", by: "me", note: "too busy" }, "Bearer tok"],
      ["/projects/example-teasers/teasers/T1/draft", { to: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" }, "Bearer tok"],
      ["/projects/example-teasers/identities/keeper/1/training/select", {}, "Bearer tok"],
      ["/drafts/3f9c0e1a2b4d5e6f/identity-check", {}, "Bearer tok"],
    ]);
  });
  it("shows a teaser draft's refusal as argus-mint's message, word for word", async () => {
    const detail = "T1 has no background chosen yet (its `background` in the teaser links)";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail }), { status: 409 })));
    resetHealthMemo(health({ teasers: true }));
    await expect(makeTeaserDraft("example-teasers", "T1", "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC")).rejects.toMatchObject({ message: detail, status: 409 });
  });
});

describe("template check", () => {
  it("isn't asked of a server that can't check", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ check_templates: false }));
    await expect(checkTemplate("example-portrait", 3)).rejects.toBeInstanceOf(CapabilityRefused);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("returns argus-mint's problems as reported", async () => {
    const body = { template: { id: "example-portrait", version: 3 }, ok: false, problems: ["no workflow renders flux/x with 2 LoRAs"] };
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    resetHealthMemo(health({ check_templates: true }));
    expect(await checkTemplate("example-portrait", 3)).toEqual(body);
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toMatch(/\/templates\/example-portrait\/3\/check$/);
  });
});

describe("errors", () => {
  it("reads FastAPI's detail, including structured ones", async () => {
    expect(await readError(new Response(JSON.stringify({ detail: "nope" }), { status: 409 }))).toBe("nope");
    expect(await readError(new Response(JSON.stringify({ detail: { error: "all rejected" } }), { status: 422 }))).toBe("all rejected");
  });
});

// pack-argus-assay-230cd51fa1: a font's path stays under its frame's fonts route.
describe("frameFont", () => {
  it("refuses a path that would leave the frame's fonts", async () => {
    const { frameFont } = await import("./api");
    for (const font of ["../../../drafts/x/image", "fonts/../../layout", "./A.ttf", "fonts//A.ttf", "/A.ttf", "A.ttf/", ".."])
      expect(() => frameFont("card-green", 1, font), font).toThrow(/outside its fonts/);
    expect(frameFont("card-green", 1, "fonts/A B.ttf")).toMatch(/\/frames\/card-green\/1\/fonts\/fonts\/A%20B\.ttf$/);
    expect(frameFont("card-green", 1, "..A.ttf")).toMatch(/\/fonts\/\.\.A\.ttf$/);
  });
});

describe("the training record", () => {
  it("is asked for with the moderator token in Authorization, never in the URL", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => "rec-secret-tok", setItem: () => {}, removeItem: () => {} });
    const fetch = vi.fn(async () => new Response(JSON.stringify({ record: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await getTraining("example-teasers", "keeper", 1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/projects\/example-teasers\/identities\/keeper\/1\/training$/);
    expect(url).not.toContain("rec-secret-tok");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer rec-secret-tok");
  });
});

describe("training candidate images", () => {
  it("fetches a candidate with the moderator token in Authorization, never in the URL, and returns an object URL", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => "cand-secret-tok", setItem: () => {}, removeItem: () => {} });
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/cand-7");
    const fetch = vi.fn(async () => new Response(new Blob(["png-bytes"], { type: "image/png" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const url = await fetchTrainingCandidate("example-teasers", "keeper", 1, 7);
    expect(url).toBe("blob:http://localhost/cand-7");
    expect(createSpy).toHaveBeenCalledTimes(1);
    const [reqUrl, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(reqUrl).toMatch(/\/projects\/example-teasers\/identities\/keeper\/1\/training\/candidates\/7$/);
    expect(reqUrl).not.toContain("cand-secret-tok");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer cand-secret-tok");
    createSpy.mockRestore();
  });

  it("surfaces 401 and 403 refusals as ApiError with argus-mint's message", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => "wrong-tok", setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "invalid moderator token" }), { status: 401 })));
    await expect(fetchTrainingCandidate("example-teasers", "keeper", 1, 1)).rejects.toMatchObject({
      message: "invalid moderator token",
      status: 401,
    });
    expect(() => trainingCandidate("example-teasers", "keeper", 1, 1)).toThrow(ApiError);
  });
});
