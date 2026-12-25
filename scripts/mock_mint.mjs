#!/usr/bin/env node
// A stand-in argus-mint for assay's demo mode: serves fixture/ (recorded from `argus-mint serve`
// by argus-mint's scripts/api_fixture.py) on MOCK_PORT, with state in memory so the flow can be
// clicked through without a GPU, darkroom, IPFS or a wallet:
//   reviews change a draft's status, catalogue decisions stick, samples "render" after a delay,
//   creating a draft clones the fixture's pending one, publishing reuses the published result.
//   teaser project files are saved and reviewed in memory (mock_projects.mjs).
// The pre-rendered library is served when the fixture has one (library.json and library/<id>.jpg,
// thumbnails of a subset). A draft from it records the entry, but keeps the pending draft's image.
// It checks no token and no signature, and composites nothing (a frame preview returns a
// recorded framed image). Its /health says `mock: true`, which offers "Approve as demo owner".
// Since it checks nothing, it listens on loopback only (MOCK_HOST; a container sets 0.0.0.0 and publishes the port
// on the host's loopback), answers CORS only for assay's own origins (MOCK_ORIGINS, comma-separated) and takes a
// write (a JSON POST) only from one of them.
import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { MockProjects } from "./mock_projects.mjs";
import { MockTeasers } from "./mock_teasers.mjs";

// MOCK_FIXTURE serves another recording (a dry run's, say) in place of fixture/.
const root = process.env.MOCK_FIXTURE ? resolve(process.env.MOCK_FIXTURE) : join(dirname(fileURLToPath(import.meta.url)), "..", "fixture");
const port = Number(process.env.MOCK_PORT ?? 8108);
const STEP_MS = Number(process.env.MOCK_STEP_MS ?? 1500);
// pack-argus-assay-aab5160f94: not every interface, and not every page the user has open, can drive it.
const host = process.env.MOCK_HOST || "127.0.0.1";
const origins = new Set((process.env.MOCK_ORIGINS || "http://localhost:3108,http://127.0.0.1:3108").split(",").map((o) => o.trim()).filter(Boolean));
const read = (rel) => JSON.parse(readFileSync(join(root, rel), "utf8"));
const png = (rel) => readFileSync(join(root, rel));

const library = existsSync(join(root, "library.json")) ? read("library.json") : null;
const libraryEntry = (id) => library?.items.find((i) => i.id === id);
const health = { ...read("health.json"), mock: true };
// No darkroom behind the mock, so no template check (web/src/lib/demoMint.ts says the same).
// It keeps teaser project saves and reviews in memory (mock_projects.mjs), so the moderator can author here.
// No argus-proof, curator, lens or forge either: no identity check and no training (mock_teasers.mjs).
health.capabilities = {
  ...health.capabilities, library: Boolean(library?.items.length), check_templates: false, author_catalogue: true,
  identity_training: false, identity_check: false,
};
const templates = read("templates.json");
const frames = read("frames.json");
const bios = read("bios.json");
const projects = new MockProjects(root, frames);
const drafts = new Map(); // id -> detail
const images = new Map(); // id -> { image, art }
// Kept oldest first (drafts.json is newest first), so a draft made here goes last and the list, reversed, is
// newest first as in argus-mint. make_tape.mjs stores the tape the same way for lib/demoMint.ts (parity.test.ts).
for (const item of [...read("drafts.json").items].reverse()) {
  drafts.set(item.id, read(`drafts/${item.id}.json`));
  images.set(item.id, { image: png(`drafts/${item.id}/image.png`), art: png(`drafts/${item.id}/art.png`) });
}
// Recorded layouts (Pillow's, from argus-mint), reused when that frame's slot text matches exactly.
// The key includes the frame: the same slot and words on another frame are a different placement
// (lib/demoMint.ts layoutKey is the same).
const recordedLayouts = new Map(); // `${frame}@${version}\u0000${slot}\u0000${text}` -> slot layout
for (const id of drafts.keys()) {
  const f = join(root, "drafts", id, "layout.json");
  if (!existsSync(f)) continue;
  const frame = drafts.get(id)?.draft?.frame;
  if (!frame) continue;
  for (const [slot, l] of Object.entries(JSON.parse(readFileSync(f, "utf8")).slots ?? {})) {
    recordedLayouts.set(`${frame.id}@${frame.version}\u0000${slot}\u0000${l.lines.map((x) => x.text).join(" ")}`, l);
  }
}

// Without Pillow, a new text gets an approximate layout: average glyph width ~0.5em.
function approxLayout(box, text) {
  const size = box.size ?? 48;
  const perLine = Math.max(1, Math.floor(box.width / (size * 0.5)));
  const words = text.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (box.wrap && cur && (cur + " " + w).length > perLine) (lines.push(cur), (cur = w));
    else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  const ascent = Math.round(size * 0.8), descent = Math.round(size * 0.25);
  const lineH = Math.round((ascent + descent) * (box.line_spacing ?? 1.15));
  const blockH = lineH * (lines.length - 1) + ascent + descent;
  let y = box.valign === "top" ? box.y : box.y + Math.floor((box.height - blockH) / 2);
  return {
    font: box.font ?? null, size, ascent, descent,
    effects: { shadow: Math.max(1, Math.round(size * 0.06)), outline: Math.max(1, Math.round(size * 0.05)), glow: Math.max(2, Math.round(size * 0.18)) },
    lines: lines.map((t) => {
      const w = t.length * size * 0.5;
      const x = box.align === "left" ? box.x : box.align === "right" ? box.x + box.width - w : box.x + (box.width - w) / 2;
      const out = { text: t, x: Math.round(x), y };
      y += lineH;
      return out;
    }),
  };
}

const samples = new Map();
const sampleImages = new Map(); // `${id}/${n}/${which}` -> bytes
for (const job of read("samples.json").items) {
  samples.set(job.id, read(`samples/${job.id}.json`));
  for (const f of readdirSync(join(root, "samples", job.id))) {
    const [n, which] = f.replace(".png", "").split("-");
    sampleImages.set(`${job.id}/${n}/${which}`, png(`samples/${job.id}/${f}`));
  }
}
// Backgrounds, teaser drafts, the tracker, posts and training: what the fixture recorded, writes in memory.
const teasers = new MockTeasers(root, drafts, images, { projects, frames });
const template = [...samples.values()][0];
const published = [...drafts.values()].find((d) => d.published)?.published;
const pendingId = [...drafts.values()].find((d) => d.status === "pending")?.id;
// A new draft starts from the pending draft as recorded, not as the session has since edited it.
const pendingAsRecorded = pendingId && structuredClone(drafts.get(pendingId));
const id16 = () => randomBytes(8).toString("hex");
const now = () => new Date().toISOString();

function send(res, status, body, type = "application/json") {
  const origin = res.req.headers.origin;
  res.writeHead(status, {
    "Content-Type": type,
    ...(origin && origins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    Vary: "Origin",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}
const fail = (res, status, detail) => send(res, status, { detail });
const body = (req) =>
  new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    // Reject rather than throw in the listener: a bad body is a 500, not a crashed mock.
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
  });

function summary(d) {
  const x = d.draft;
  return {
    id: d.id, name: x.name, to: x.to, status: d.status, awaiting: d.awaiting, created_at: x.created_at,
    template: { id: x.request.template_id, version: x.request.template_version },
    frame: x.frame ? { id: x.frame.id, version: x.frame.version } : null, image_sha256: x.image_sha256,
    kind: x.kind ?? "card", teaser: x.teaser ? { project: x.teaser.project.id, number: x.teaser.number } : null,
  };
}

const STALE_IMAGE = "the card was redrawn since that image was shown: look at the new one and decide again";

function review(d, role, approve, by, note, imageSha256) {
  if (d.status === "published") return "this draft is already published";
  if (imageSha256 != null && imageSha256 !== d.draft.image_sha256) return STALE_IMAGE;
  // Only reviews of the current image count, as in argus-mint.
  if (d.status !== "pending" || !d.awaiting.includes(role)) return `the ${role} can't review this draft now`;
  d.draft.reviews = [...(d.draft.reviews ?? []), { role, decision: approve ? "approved" : "rejected", by, at: now(), image_sha256: d.draft.image_sha256, note }];
  d.awaiting = d.awaiting.filter((r) => r !== role);
  d.status = !approve ? "rejected" : d.awaiting.length ? "pending" : "approved";
  return null;
}

const catalogue = { templates: [templates, "template"], frames: [frames, "frame"], bios: [bios, "bio"] };

// A frame route: `/frames/<id>/<version>/<what>[/<rest>]`. A project's own frame is `<project>/<name>` (wire 1.16),
// sent with the `/` plain or as `%2F`; argus-mint routes on the decoded path, and the version (digits) followed by a
// fixed word parses only one way. lib/demoMint.ts frameRoute is the same (parity.test.ts, frameIds.test.ts).
const FRAME_ROUTE = /^\/frames\/([a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)?)\/(\d+)\/([a-z]+)(?:\/(.+))?$/;
function frameRoute(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const m = FRAME_ROUTE.exec(path);
  return m ? { id: m[1], version: Number(m[2]), what: m[3], rest: m[4] ?? "" } : null;
}
/** A frame's files in the fixture (and the tape): `frames/<id>/<version>/`, a project's frame in nested directories. */
const frameDir = (id, version) => join(root, "frames", ...id.split("/"), String(version));

createServer(async (req, res) => {
  const url = new URL(req.url, "http://mock");
  const p = url.pathname.split("/").filter(Boolean);
  const fr = frameRoute(url.pathname);
  if (req.method === "OPTIONS") return send(res, 204, "", "text/plain");
  try {
    if (req.method === "GET") {
      if (url.pathname === "/health") return send(res, 200, health);
      if (p.length === 1 && catalogue[p[0]]) return send(res, 200, catalogue[p[0]][0]);
      if (fr?.what === "overlay" && !fr.rest) {
        const file = join(frameDir(fr.id, fr.version), "overlay.png");
        return existsSync(file) ? send(res, 200, readFileSync(file), "image/png") : fail(res, 404, "no frame");
      }
      if (fr?.what === "fonts" && fr.rest) {
        const file = join(frameDir(fr.id, fr.version), "fonts", fr.rest);
        return fr.rest.includes("..") || !existsSync(file) ? fail(res, 404, "no such font") : send(res, 200, readFileSync(file), "font/ttf");
      }
      if (url.pathname === "/library") return library ? send(res, 200, library) : fail(res, 404, "no pre-rendered library is served here");
      if (p[0] === "library" && p[2] === "image") {
        // The fixture holds one thumbnail per entry, which stands in for every size.
        const file = join(root, "library", `${p[1]}.jpg`);
        return libraryEntry(p[1]) && existsSync(file) ? send(res, 200, readFileSync(file), "image/jpeg") : fail(res, 404, `no library entry ${p[1]}`);
      }
      if (url.pathname === "/drafts") {
        const status = url.searchParams.get("status");
        const items = [...drafts.values()].filter((d) => !status || d.status === status).map(summary).reverse();
        return send(res, 200, { items, total: items.length });
      }
      if (p[0] === "drafts" && p.length === 2) return drafts.has(p[1]) ? send(res, 200, drafts.get(p[1])) : fail(res, 404, `no draft ${p[1]}`);
      if (p[0] === "drafts" && p.length === 3) return images.has(p[1]) ? send(res, 200, images.get(p[1])[p[2] === "art" ? "art" : "image"], "image/png") : fail(res, 404, "no draft");
      if (url.pathname === "/samples") {
        const items = [...samples.values()].reverse();
        return send(res, 200, { items, total: items.length });
      }
      if (p[0] === "samples" && p.length === 2) return samples.has(p[1]) ? send(res, 200, samples.get(p[1])) : fail(res, 404, "no sample job");
      if (p[0] === "samples" && p.length === 4) {
        const img = sampleImages.get(`${p[1]}/${p[2]}/${p[3]}`);
        return img ? send(res, 200, img, "image/png") : fail(res, 404, "no image");
      }
      const layer = teasers.get(url);
      if (layer) return send(res, layer.status, layer.body, layer.type);
      const project = projects.get(url.pathname);
      if (project) return send(res, project.status, project.body);
      return fail(res, 404, "not found");
    }
    // pack-argus-assay-20f68c6730: CORS only hides the answer; a cross-site form post (text/plain, no preflight)
    // still runs. So a write must come from one of assay's origins and be JSON, which no page elsewhere can send
    // without a preflight this mock refuses. A browser always sends Origin on a POST; a client that sends none
    // (curl, a script) says which page it stands for with -H "Origin: ...".
    const origin = req.headers.origin;
    if (!origin || !origins.has(origin)) return fail(res, 403, `writes are taken only from assay's origins (MOCK_ORIGINS), not ${origin ?? "a request with no Origin"}`);
    if (!/^application\/json\s*(?:;|$)/i.test(req.headers["content-type"] ?? "")) return fail(res, 415, "a write's body is application/json");
    const b = await body(req);
    const authored = projects.post(url.pathname, b);
    if (authored) return send(res, authored.status, authored.body);
    const layered = teasers.post(url.pathname, b);
    if (layered) return send(res, layered.status, layered.body);
    if (url.pathname === "/drafts") {
      // A library entry brings its variables, seed and checkpoint, as in argus-mint.
      const entry = b.library == null ? null : libraryEntry(b.library);
      if (b.library != null && !library) return fail(res, 503, "no pre-rendered library is served here (ARGUS_MINT_LIBRARY_DIR)");
      if (b.library != null && !entry) return fail(res, 404, `no library entry ${b.library}`);
      if (entry && b.model != null && b.model !== entry.model) return fail(res, 422, `library entry ${entry.id} was rendered with ${entry.model}`);
      // Another recording (MOCK_FIXTURE) may have no pending draft to clone: say so, not a TypeError's 500.
      if (!pendingAsRecorded) return fail(res, 503, "the fixture has no pending draft to clone");
      const base = structuredClone(pendingAsRecorded);
      const id = id16();
      Object.assign(base.draft, { name: b.name, to: b.to, texts: b.texts ?? {}, created_at: now(), reviews: [], library: entry?.id ?? null });
      if (entry) Object.assign(base.draft.request, { model: entry.model, variables: entry.variables, seed: entry.seed });
      else {
        if (b.model) base.draft.request.model = b.model;
        // The chosen LoRAs join the template's own, at the weight asked for (the mock checks none of it).
        if (b.loras?.length) base.draft.request.loras = [...(base.draft.request.loras ?? []), ...b.loras.map((l) => ({ name: l.name, weight: l.weight ?? 1, trigger_words: [] }))];
      }
      Object.assign(base, { id, status: "pending", awaiting: ["moderator", "owner"], published: null });
      drafts.set(id, base);
      images.set(id, images.get(pendingId));
      await new Promise((r) => setTimeout(r, STEP_MS));
      return send(res, 201, base);
    }
    if (p[0] === "drafts" && p[2] === "challenge") {
      const d = drafts.get(p[1]);
      if (!d) return fail(res, 404, "no draft");
      const statement = b.action === "edit" ? `Change the card text of argus-mint draft ${d.id}.` : `${b.approve ? "Approve" : "Reject"} the card image of argus-mint draft ${d.id} for minting.`;
      const message = `localhost:3108 wants you to sign in with your Ethereum account:\n${d.draft.to}\n\n${statement}\n\nURI: https://localhost:3108\nVersion: 1\nChain ID: 84532\nNonce: mock${id16()}\nIssued At: ${now()}\nResources:\n- urn:argus-mint:draft:${d.id}\n- urn:sha256:${d.draft.image_sha256}`;
      return send(res, 200, { message, nonce: "mock", expires_at: new Date(Date.now() + 600_000).toISOString() });
    }
    if (p[0] === "drafts" && p[2] === "review") {
      const d = drafts.get(p[1]);
      if (!d) return fail(res, 404, "no draft");
      if (b.image_sha256 !== undefined && b.image_sha256 !== null && (typeof b.image_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(b.image_sha256)))
        return fail(res, 422, "image_sha256 must be 64 lowercase hex digits");
      const problem = review(d, b.role, b.approve, b.role === "owner" ? d.draft.to : b.by, b.note ?? "", b.image_sha256);
      return problem ? fail(res, 409, problem) : send(res, 200, d);
    }
    if (fr?.what === "layout" && !fr.rest) {
      const entry = frames.find((e) => e.frame.id === fr.id && e.frame.version === fr.version);
      if (!entry) return fail(res, 404, "no frame");
      const slots = {};
      for (const [slot, text] of Object.entries(b.texts ?? {})) {
        const box = entry.frame.texts?.[slot];
        if (!box) return fail(res, 422, `no text slot ${slot}`);
        if (text) slots[slot] = recordedLayouts.get(`${fr.id}@${fr.version}\u0000${slot}\u0000${text.split(/\s+/).join(" ")}`) ?? approxLayout(box, text);
      }
      return send(res, 200, { width: entry.width, height: entry.height, slots });
    }
    if (p[0] === "drafts" && p[2] === "edit") {
      // The owner's text and style edits. The mock can't redraw the card, so the image stays the same;
      // the record changes as argus-mint's would (new image hash, both approvals again, the edit recorded).
      const d = drafts.get(p[1]);
      if (!d) return fail(res, 404, "no draft");
      if (d.status === "published") return fail(res, 409, "a published card can't be edited");
      const fields = [];
      if (b.name && b.name !== d.draft.name) (d.draft.name = b.name), fields.push("name");
      if (b.bio && d.draft.bio && b.bio !== d.draft.bio.text) {
        if (d.draft.description === d.draft.bio.text) d.draft.description = b.bio;
        d.draft.bio = { ...d.draft.bio, text: b.bio, edited: true };
        fields.push("bio");
      }
      for (const [slot, text] of Object.entries(b.texts ?? {})) {
        if ((d.draft.texts[slot] ?? "") === text) continue;
        if (text) d.draft.texts[slot] = text;
        else delete d.draft.texts[slot];
        fields.push(`texts.${slot}`);
      }
      if (b.style !== undefined && b.style !== null && JSON.stringify(b.style) !== JSON.stringify(d.draft.style ?? {})) {
        const plain = !b.style.tint && !Object.keys(b.style.slots ?? {}).length;
        d.draft.style = plain ? null : b.style;
        fields.push("style");
      }
      if (!fields.length) return fail(res, 409, "nothing changed");
      // The mock can't bake: the image stays, the record changes as argus-mint's would.
      d.draft.image_sha256 = randomBytes(32).toString("hex");
      const by = d.draft.to; // only the owner edits
      d.draft.edits = [...(d.draft.edits ?? []), { role: "owner", by, at: now(), fields, image_sha256: d.draft.image_sha256 }];
      Object.assign(d, { status: "pending", awaiting: ["moderator", "owner"] });
      return send(res, 200, d);
    }
    if (p[0] === "drafts" && p[2] === "publish") {
      const d = drafts.get(p[1]);
      if (!d) return fail(res, 404, "no draft");
      if (d.status !== "approved") return fail(res, 409, "the card image still needs approval");
      // Checked before the draft changes, so a fixture without a published result leaves it as it was.
      if (!published) return fail(res, 503, "the fixture has no published result to reuse");
      d.published = { ...structuredClone(published), reviews: d.draft.reviews };
      d.published.metadata.name = d.draft.name;
      d.status = "published";
      return send(res, 200, d);
    }
    // A frame's review takes a project's two-part id too (frameRoute); a template's or bio's id is one segment.
    const decision = fr?.what === "review" && !fr.rest ? { plural: "frames", id: fr.id, version: fr.version }
      : p.length === 4 && p[0] !== "frames" && catalogue[p[0]] && p[3] === "review" ? { plural: p[0], id: p[1], version: Number(p[2]) } : null;
    if (decision) {
      const [list, kind] = catalogue[decision.plural];
      const entry = list.find((e) => e[kind].id === decision.id && e[kind].version === decision.version);
      if (!entry) return fail(res, 404, `no ${kind}`);
      // As argus-mint's wire: "approve" or "retire", nothing else (lib/demoMint.ts says the same).
      if (b.decision !== "approve" && b.decision !== "retire") return fail(res, 422, 'decision must be "approve" or "retire"');
      const obj = entry[kind];
      if (b.decision === "approve" && obj.status !== "draft") return fail(res, 409, "only a draft can be approved");
      if (b.decision === "retire" && obj.status !== "approved") return fail(res, 409, "only an approved file can be retired");
      obj.status = b.decision === "approve" ? "approved" : "retired";
      if (b.decision === "approve") Object.assign(obj, { approved_by: b.by, approved_at: now().slice(0, 10) });
      return send(res, 200, { kind, id: obj.id, version: obj.version, status: obj.status, hash: entry.hash, file: entry.file });
    }
    if (url.pathname === "/samples") {
      // argus-mint's SampleRequest: 1 to 12 renders (a count of 0 would leave the job running for good).
      if (b.count !== undefined && !(Number.isInteger(b.count) && b.count >= 1 && b.count <= 12)) return fail(res, 422, "count must be a whole number from 1 to 12");
      const id = id16();
      const job = { id, status: "running", created_at: now(), finished_at: null, error: null, request: { count: 4, variables: {}, seed: 0, name: "Sample", texts: {}, ...b }, items: [] };
      samples.set(id, job);
      const recorded = template.items;
      for (let n = 1; n <= job.request.count; n++) {
        setTimeout(() => {
          const from = recorded[(n - 1) % recorded.length];
          job.items.push({ ...from, n, framed: from.framed && Boolean(b.frame) });
          for (const which of ["art", "framed"]) {
            const img = sampleImages.get(`${template.id}/${from.n}/${which}`);
            if (img) sampleImages.set(`${id}/${n}/${which}`, img);
          }
          if (n === job.request.count) Object.assign(job, { status: "done", finished_at: now() });
        }, n * STEP_MS);
      }
      return send(res, 202, job);
    }
    if (fr?.what === "preview" && !fr.rest) {
      const any = [...sampleImages.entries()].find(([k]) => k.endsWith("/framed"));
      return any ? send(res, 200, any[1], "image/png") : fail(res, 404, "no recorded framed image");
    }
    return fail(res, 404, "not found");
  } catch (e) {
    return fail(res, 500, String(e));
  }
}).listen(port, host, () => console.log(`mock argus-mint on http://${host}:${port} (fixture: ${root}${existsSync(root) ? "" : " MISSING"})`));
