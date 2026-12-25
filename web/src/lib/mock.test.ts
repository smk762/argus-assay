/**
 * The mock argus-mint (scripts/mock_mint.mjs and its mock_projects.mjs and mock_teasers.mjs) on its own: what it
 * answers that the hosted demo never sees (new drafts, sample runs, project saves, paths it must refuse).
 */
import { type ChildProcess, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MockProjects } from "../../../scripts/mock_projects.mjs";
import type { DraftDetail, DraftList } from "./types";

const FIXTURE = fileURLToPath(new URL("../../../fixture", import.meta.url));
const MOCK = fileURLToPath(new URL("../../../scripts/mock_mint.mjs", import.meta.url));

let mock: ChildProcess;
let base = "";

/** Starts the mock on a random port over `fixture`; resolves with the process and its address. */
async function startMock(fixture: string): Promise<{ proc: ChildProcess; url: string }> {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, [MOCK], {
    env: { ...process.env, MOCK_PORT: String(port), MOCK_STEP_MS: "0", MOCK_FIXTURE: fixture },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const url = await new Promise<string>((resolve, reject) => {
    proc.stdout!.on("data", (b: Buffer) => {
      const at = /mock argus-mint on (http:\/\/\S+)/.exec(b.toString());
      if (at) resolve(at[1]);
    });
    proc.on("exit", (code) => reject(new Error(`the mock exited (${code})`)));
  });
  return { proc, url };
}

beforeAll(async () => {
  ({ proc: mock, url: base } = await startMock(FIXTURE));
}, 20_000);

afterAll(() => {
  mock?.kill();
});

async function ask(method: "GET" | "POST", path: string, body?: unknown, at = base) {
  const r = await fetch(`${at}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer test", Origin: "http://localhost:3108" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
}

describe("the mock argus-mint", () => {
  it("makes a new draft from the pending draft as recorded, not as since edited", async () => {
    const pending = ((await ask("GET", "/drafts?status=pending&limit=100")).body as DraftList).items;
    for (const d of pending) await ask("POST", `/drafts/${d.id}/edit`, { bio: "An edited bio.", style: { tint: "#ff0000" } });
    const made = await ask("POST", "/drafts", { name: "Fresh", to: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" });
    expect(made.status).toBe(201);
    const d = made.body as DraftDetail;
    expect(d.draft.edits ?? []).toEqual([]);
    expect(d.draft.bio?.text).not.toBe("An edited bio.");
    expect(d.draft.style ?? null).toBeNull();
  });

  // pack-argus-assay-aab5160f94: it checks no token, so it listens on loopback and lets only assay's pages call it.
  it("listens on loopback and answers CORS only for assay's origin", async () => {
    expect(new URL(base).hostname).toBe("127.0.0.1");
    const from = async (origin: string) =>
      (await fetch(`${base}/health`, { method: "OPTIONS", headers: { Origin: origin } })).headers.get("access-control-allow-origin");
    expect(await from("http://localhost:3108")).toBe("http://localhost:3108");
    expect(await from("https://evil.example")).toBeNull();
  });

  // pack-argus-assay-20f68c6730: CORS hides only the answer, so a write from another page must be refused, not run.
  it("takes a write only from assay's origin, and only as JSON", async () => {
    const pending = ((await ask("GET", "/drafts?status=pending&limit=100")).body as DraftList).items[0]!;
    const review = JSON.stringify({ role: "moderator", approve: false, by: "csrf", note: "" });
    const write = (headers: Record<string, string>) => fetch(`${base}/drafts/${pending.id}/review`, { method: "POST", headers, body: review });
    // A form post from another site: text/plain, no preflight.
    expect((await write({ "Content-Type": "text/plain", Origin: "https://evil.example" })).status).toBe(403);
    expect((await write({ "Content-Type": "application/json", Origin: "https://evil.example" })).status).toBe(403);
    expect((await write({ "Content-Type": "application/json" })).status, "no Origin").toBe(403);
    expect((await write({ "Content-Type": "text/plain", Origin: "http://localhost:3108" })).status, "not JSON").toBe(415);
    const after = (await ask("GET", `/drafts/${pending.id}`)).body as DraftDetail;
    expect(after.status).toBe("pending");
    expect((after.draft.reviews ?? []).filter((r) => r.by === "csrf")).toEqual([]);
  });

  it("refuses a sample count argus-mint would, rather than run a job that never finishes", async () => {
    for (const count of [0, -1, 13, 2.5, "4"]) expect((await ask("POST", "/samples", { count })).status, String(count)).toBe(422);
    const job = await ask("POST", "/samples", { count: 1 });
    expect(job.status).toBe(202);
  });

  it("reads a background only from a known project, never from a path the id climbs to", async () => {
    // A PNG outside the fixture, where a project id of `../../..` would put a background.
    const outside = mkdtempSync(join(tmpdir(), "assay-mock-"));
    try {
      mkdirSync(join(outside, "backgrounds"));
      writeFileSync(join(outside, "backgrounds", "leak.png"), "not for the mock to serve");
      const pid = encodeURIComponent(relative(join(FIXTURE, "projects"), outside));
      expect((await ask("GET", `/projects/${pid}/backgrounds/leak/image`)).status).toBe(404);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("answers a POST with a malformed escape as not found", async () => {
    for (const path of ["/drafts/%E0/posted", "/projects/%E0/backgrounds/x/review", "/projects/example-teasers/files/scene/%E0/1"])
      expect((await ask("POST", path, {})).status, path).toBe(404);
  });
});

type SceneDoc = { id: string; sampling: { steps: number } } & Record<string, unknown>;

describe("the mock's project files", () => {
  const frames = JSON.parse(readFileSync(join(FIXTURE, "frames.json"), "utf8"));
  const scene = () => {
    const detail = JSON.parse(readFileSync(join(FIXTURE, "projects", "example-teasers.json"), "utf8"));
    const recorded = detail.files.find((f: { kind: string }) => f.kind === "scene").doc;
    // A saved file is a draft: the review fields are argus-mint's to set.
    return Object.fromEntries(Object.entries(recorded).filter(([k]) => !["status", "approved_by", "approved_at", "guard"].includes(k))) as SceneDoc;
  };
  const save = (m: MockProjects, doc: Record<string, unknown>) =>
    m.post(`/projects/example-teasers/files/scene/${doc.id}/99`, { doc: { ...doc, version: 99 } });

  it("hashes a file's nested fields too", () => {
    const m = new MockProjects(FIXTURE, frames);
    const doc = scene();
    const a = save(m, doc);
    expect(a?.status).toBe(200);
    const b = save(m, { ...doc, sampling: { ...doc.sampling, steps: doc.sampling.steps + 1 } });
    expect(b?.status).toBe(200);
    expect(b?.body.file.hash).not.toBe(a?.body.file.hash);
    // Key order alone isn't a change.
    const c = save(m, Object.fromEntries(Object.entries(doc).reverse()));
    expect(c?.body.file.hash).toBe(a?.body.file.hash);
  });

  it("hashes an approved file as approved, as argus-mint does", () => {
    const m = new MockProjects(FIXTURE, frames);
    const recorded = JSON.parse(readFileSync(join(FIXTURE, "projects", "example-teasers.json"), "utf8")).files.find(
      (f: { kind: string }) => f.kind === "scene",
    ).doc;
    const saved = save(m, scene());
    expect(saved?.status).toBe(200);
    // The mock has no darkroom: give the draft the recorded verdicts on the same prompt, as a check would.
    m.find("example-teasers", "scene", recorded.id, 99).doc.guard = recorded.guard;
    const approved = m.post(`/projects/example-teasers/files/scene/${recorded.id}/99/review`, { decision: "approve", by: "moderator" });
    expect(approved?.status, approved?.body.detail).toBe(200);
    expect(approved?.body.doc.approved_by).toBe("moderator");
    expect(approved?.body.hash).not.toBe(saved?.body.file.hash);
    const listed = (m.get("/projects/example-teasers")?.body as { files: { id: string; version: number; hash: string }[] }).files;
    expect(listed.find((f) => f.id === recorded.id && f.version === 99)?.hash).toBe(approved?.body.hash);
  });

  // pack-argus-assay-796177235b: as argus-mint's problems() and teaser_problems(), a project's identity and teaser
  // frames are global or its own, never another project's.
  it("refuses another project's frame on an identity or a teaser", () => {
    const m = new MockProjects(FIXTURE, frames);
    const detail = JSON.parse(readFileSync(join(FIXTURE, "projects", "example-teasers.json"), "utf8"));
    const draft = (kind: string, id: string) => {
      const doc = detail.files.find((f: { kind: string; id: string }) => f.kind === kind && f.id === id).doc;
      return Object.fromEntries(Object.entries(doc).filter(([k]) => !["status", "approved_by", "approved_at", "guard", "version"].includes(k)));
    };
    const elsewhere = { id: "other-project/feed", version: 1 };
    const ident = m.post("/projects/example-teasers/files/identity/lamp/99", { doc: { ...draft("identity", "lamp"), frame: elsewhere } });
    expect(ident?.status).toBe(200);
    expect(ident?.body.checks.problems).toContain("lamp-v99.yaml: frame other-project/feed is project other-project's");
    const links = draft("teasers", "example-teasers") as { teasers: Record<string, { frame: unknown }> };
    const [n] = Object.keys(links.teasers);
    const teasers = m.post("/projects/example-teasers/files/teasers/example-teasers/99", {
      doc: { ...links, teasers: { ...links.teasers, [n]: { ...links.teasers[n], frame: elsewhere } } },
    });
    expect(teasers?.status).toBe(200);
    expect(teasers?.body.checks.problems.some((p: string) => p.endsWith(`${n}: frame other-project/feed is project other-project's`))).toBe(true);
  });

  // pack-argus-assay-6f7fe84c92: one project.yaml holds every version, so a new version doesn't replace a reviewed one.
  it("refuses a new project.yaml version over an approved one, as argus-mint does", () => {
    const m = new MockProjects(FIXTURE, frames);
    const detail = JSON.parse(readFileSync(join(FIXTURE, "projects", "example-teasers.json"), "utf8"));
    const approved = detail.files.find((f: { kind: string }) => f.kind === "project");
    expect(approved.status).toBe("approved");
    const doc = Object.fromEntries(Object.entries(approved.doc).filter(([k]) => !["status", "approved_by", "approved_at", "guard", "version"].includes(k)));
    const res = m.post(`/projects/example-teasers/files/project/example-teasers/${approved.version + 1}`, { doc });
    expect(res?.status).toBe(409);
    expect(res?.body.detail).toMatch(/holds approved v1; only a draft one can be replaced/);
    const files = (m.get("/projects/example-teasers")?.body as { files: { kind: string; version: number; status: string }[] }).files;
    expect(files.filter((f) => f.kind === "project").map((f) => [f.version, f.status])).toEqual([[approved.version, "approved"]]);
  });

  // pack-argus-assay-faeccf764e: argus-mint's models forbid extra fields, an inherited name's as much as any.
  it("refuses a field named like an object's inherited one, rather than dropping or inheriting it", () => {
    const m = new MockProjects(FIXTURE, frames);
    const { prompt, ...doc } = scene();
    for (const body of ['{"__proto__": {"prompt": "Smuggled"}}', '{"constructor": "x"}', '{"toString": "x"}']) {
      const extra = JSON.parse(body) as Record<string, unknown>;
      const res = save(m, { ...scene(), ...extra });
      expect(res?.status, body).toBe(422);
      expect(res?.body.detail, body).toMatch(/extra fields not permitted: (__proto__|constructor|toString)/);
    }
    // A field the doc lacks isn't filled from its prototype either.
    const smuggled = save(m, { ...(JSON.parse(`{"__proto__": {"prompt": ${JSON.stringify(prompt)}}}`) as Record<string, unknown>), ...doc });
    expect(smuggled?.status).toBe(422);
  });

  // wire 1.19: a pose is a project file like the rest, and a teaser names one only for a figure painted in.
  describe("poses", () => {
    const pose = (over: Record<string, unknown> = {}) => ({
      project: "example-teasers",
      description: "standing, one arm raised",
      source: "synthetic",
      width: 512,
      height: 768,
      keypoints: Array.from({ length: 133 }, (_, i) => [i, i * 2, 0.9]),
      ...over,
    });
    const savePose = (m: MockProjects, doc: Record<string, unknown>, id = "arm-raised") =>
      m.post(`/projects/example-teasers/files/pose/${id}/1`, { doc: { ...doc, id, version: 1 } });

    it("saves a pose as a draft with argus-mint's defaults, and refuses a malformed one", () => {
      const m = new MockProjects(FIXTURE, frames);
      const saved = savePose(m, pose());
      expect(saved?.status).toBe(200);
      expect(saved?.body.file).toMatchObject({ kind: "pose", status: "draft", file: "poses/arm-raised-v1.json" });
      expect(saved?.body.file.doc).toMatchObject({ strength: 0.8, hands: true, face: true, fit: "skeleton", controlnet: null, source_sha256: null });
      expect(savePose(m, pose({ keypoints: [[0, 0, 1]] }), "short")?.body.detail).toMatch(/keypoints are 133/);
      expect(savePose(m, pose({ fit: "stretch" }), "fit")?.body.detail).toMatch(/fit is contain, cover or skeleton/);
      expect(savePose(m, pose({ description: "" }), "blank")?.status).toBe(422);
    });

    it("finds a teaser's missing pose, and a pose on a viewpoint teaser", () => {
      const m = new MockProjects(FIXTURE, frames);
      const detail = JSON.parse(readFileSync(join(FIXTURE, "projects", "example-teasers.json"), "utf8"));
      const links = detail.files.filter((f: { kind: string }) => f.kind === "teasers").at(-1).doc;
      const teasers = Object.fromEntries(
        Object.entries(links.teasers as Record<string, Record<string, unknown>>).map(([n, t]) => [n, { ...t, pose: { id: "arm-raised", version: 1 } }]),
      );
      const doc = { project: "example-teasers", teasers };
      const res = m.post("/projects/example-teasers/files/teasers/example-teasers/99", { doc });
      expect(res?.status).toBe(200);
      const problems: string[] = res?.body.checks.problems;
      expect(problems.some((p) => p.endsWith("T1: no pose arm-raised v1"))).toBe(true);
      expect(problems.some((p) => p.endsWith("T2: a pose is for a figure painted into the image, and lamp is a viewpoint"))).toBe(true);
    });
  });

  it("knows only its own kinds, not an object's inherited names", () => {
    const m = new MockProjects(FIXTURE, frames);
    const before = JSON.stringify(m.get("/projects/example-teasers"));
    for (const kind of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
      expect(m.post(`/projects/example-teasers/files/${kind}/example-teasers/1`, { doc: {} })?.status, kind).toBe(404);
    }
    expect(JSON.stringify(m.get("/projects/example-teasers"))).toBe(before);
  });
});

// pack-argus-assay-f36e6752a3, pack-argus-assay-7b79209749: another recording (MOCK_FIXTURE) may lack a pending
// draft to clone or a published result to reuse; the mock says so instead of throwing a 500 mid-change.
describe("the mock over a recording with no pending or published draft", () => {
  let bare: ChildProcess;
  let at = "";
  let dir = "";
  let approved = "";

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "assay-mock-"));
    cpSync(FIXTURE, dir, { recursive: true });
    const list = JSON.parse(readFileSync(join(dir, "drafts.json"), "utf8")) as DraftList;
    const keep = list.items.filter((d) => d.status === "approved").slice(0, 1);
    approved = keep[0].id;
    writeFileSync(join(dir, "drafts.json"), JSON.stringify({ ...list, items: keep, total: keep.length }));
    ({ proc: bare, url: at } = await startMock(dir));
  }, 20_000);

  afterAll(() => {
    bare?.kill();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("refuses a new draft with a 503 when there is no pending draft to clone", async () => {
    const made = await ask("POST", "/drafts", { name: "Fresh", to: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" }, at);
    expect(made.status).toBe(503);
  });

  it("refuses to publish with a 503 when there is no published result, and leaves the draft as it was", async () => {
    const r = await ask("POST", `/drafts/${approved}/publish`, { deadline: 1900000000 }, at);
    expect(r.status).toBe(503);
    const d = (await ask("GET", `/drafts/${approved}`, undefined, at)).body as DraftDetail;
    expect(d.status).toBe("approved");
    expect(d.published ?? null).toBeNull();
  });
});
