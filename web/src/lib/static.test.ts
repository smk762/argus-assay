// The static demo: the tape made from fixture/, the in-browser argus-mint over it, and the client's
// static branch, which must read only the tape (never argus-mint's URL).
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { BIO_FIT, buildTape, checkBinary, checkBios, checkPublic, checkSpoilers, frameDir, projectsOf, refuseOutput } from "../../../scripts/make_tape.mjs";
import { DemoMint } from "./demoMint";
import { parseTape, type Tape } from "./tape";
import type { DraftDetail, DraftList } from "./types";

const FIXTURE = fileURLToPath(new URL("../../../fixture", import.meta.url));
const tape = (): Tape => parseTape(buildTape(FIXTURE));
let clock = 0;
const mint = () => new DemoMint(tape(), { now: () => new Date(Date.UTC(2026, 10, 15, 0, 0, clock++)).toISOString(), randomHex: (n) => "ab".repeat(n) });
const isCard = (d: { kind?: "card" | "teaser" }) => (d.kind ?? "card") === "card";
// A card in `status`; a pending one awaits the moderator (a teaser draft, or a card waiting only on its owner, can't
// walk the moderator's review).
const draftIn = (m: DemoMint, status: string) =>
  (m.get("/drafts").body as DraftList).items.find((d) => d.status === status && isCard(d) && (status !== "pending" || d.awaiting.includes("moderator")))!;

describe("the tape", () => {
  it("is made from the recorded fixture, with every draft's images", () => {
    const t = tape();
    expect(t.provenance.kind).toBe("recorded");
    // At least five behind every status filter, so none of the queue's views is a near-empty page.
    for (const status of ["pending", "approved", "rejected", "published"]) expect(t.drafts.filter((d) => d.status === status).length, status).toBeGreaterThanOrEqual(5);
    for (const d of t.drafts) expect(t.files).toContain(`drafts/${d.id}/image.png`);
  });

  it("carries a spoiler hold as a rule number only, never a term", () => {
    expect(checkSpoilers({ checks: { spoiler_rules: [1, 3] } }, "x")).toEqual([]);
    expect(checkSpoilers({ checks: { spoiler_rules: ["the twist"] } }, "x")[0]).toMatch(/rule numbers only/);
    expect(checkSpoilers({ files: [{ doc: { spoiler_terms: ["x"] } }] }, "x")[0]).toMatch(/files\[0\]\.doc\.spoiler_terms names a spoiler/);
    expect(checkSpoilers({ spoilers: "x" }, "x")).toHaveLength(1);
    // The recorded fixture passes, so every hold it carries (if any) is a number.
    const t = tape();
    expect(checkSpoilers(t, "tape")).toEqual([]);
  });

  it("holds each recorded project's detail, and only the neutral example", () => {
    const t = tape();
    expect(t.project_details.map((p) => p.id)).toEqual(t.projects.projects.map((p) => p.id));
    for (const p of t.projects.projects) expect(p.id).toBe("example-teasers");
    expect(parseTape({ ...buildTape(FIXTURE), projects: undefined, project_details: undefined }).project_details).toEqual([]);
    expect(() => parseTape({ ...buildTape(FIXTURE), project_details: [{ id: "../x", files: [], checks: {} }] })).toThrow(/no usable id/);
  });

  it("refuses an address that isn't on the allowlist, and secrets by name", () => {
    expect(checkPublic('"to": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"', "x")).toEqual([]);
    expect(checkPublic('"to": "0x1111111111111111111111111111111111111111"', "x")[0]).toMatch(/not on the allowlist/);
    expect(checkPublic('"pinata_jwt": "x"', "x")[0]).toMatch(/key or token/);
    expect(checkPublic('"header": "Bearer abcdef123456"', "x")[0]).toMatch(/bearer token/);
    expect(checkPublic('"text": "every gear a secret shared"', "x")).toEqual([]);
    expect(checkPublic('"url": "http://192.168.200.20:8108"', "x")[0]).toMatch(/LAN address/);
    // A 32-byte hash is not an address.
    expect(checkPublic(`"hash": "0x${"ab".repeat(32)}"`, "x")).toEqual([]);
    // pack-argus-assay-1076f1e1f3: a key is 0x + 64 hex too, so one under a name that isn't a hash's is refused.
    expect(checkPublic(`"asset_id": "0x${"ab".repeat(32)}", "contentHash": "0x${"cd".repeat(32)}"`, "x")).toEqual([]);
    expect(checkPublic(`"signer": "0x${"ab".repeat(32)}"`, "x")[0]).toMatch(/32-byte value .* "signer".* may be a key/);
    expect(checkPublic(`"note": "0x${"ab".repeat(32)}"`, "x")[0]).toMatch(/may be a key/);
    // pack-argus-assay-c6720306e7: only a hash's exact name passes, not any name with "hash" in it.
    for (const name of ["template_hash", "scene_hash", "identity_hash", "content_hash", "assetId"]) expect(checkPublic(`"${name}": "0x${"ab".repeat(32)}"`, "x"), name).toEqual([]);
    for (const name of ["signing_hash", "keyHash", "private_key_hash", "hashed_secret_value"]) expect(checkPublic(`"${name}": "0x${"ab".repeat(32)}"`, "x").join(), name).toMatch(/may be a key/);
    for (const name of ["signer_key", "signingKey", "pk", "keystore", "wallet_json"]) expect(checkPublic(`"${name}": "x"`, "x")[0], name).toMatch(/key/);
    // pack-argus-assay-a8df66587f: a key's name in capitals is still a key's.
    for (const name of ["SIGNER_KEY", "PK", "SigningKEY", "Api_Key_Value", "PRIVATEKEY"]) expect(checkPublic(`"${name}": "x"`, "x")[0], name).toMatch(/key/);
  });

  // pack-argus-assay-6b46781593: in JSON a hash's name is not enough; it must sit where argus-mint's wire puts a hash.
  it("refuses a 32-byte value under a hash's name where argus-mint puts no hash", () => {
    const k = `0x${"ab".repeat(32)}`;
    const json = (v: unknown) => JSON.stringify(v);
    // Where the wire puts them: a catalogue file's hash, a draft's references, the voucher and its typed data.
    expect(checkPublic(json([{ hash: k }]), "templates.json")).toEqual([]);
    expect(checkPublic(json({ templates: [{ hash: k }], drafts: [{ draft: { asset_id: k, request: { template_hash: k }, frame: { hash: k } } }] }), "tape")).toEqual([]);
    expect(checkPublic(json({ published: { voucher: { asset_id: k, content_hash: k }, typed_data: { message: { assetId: k, contentHash: k } } } }), "drafts/x.json")).toEqual([]);
    // A key under a hash's name anywhere else.
    expect(checkPublic(json({ wallet: { hash: k } }), "drafts/x.json").join()).toMatch(/"hash" in wallet.* may be a key/);
    expect(checkPublic(json({ hash: k }), "health.json").join()).toMatch(/may be a key/);
    expect(checkPublic(json({ signer: { asset_id: k } }), "tape").join()).toMatch(/may be a key/);
    expect(checkPublic(json([{ hash: k }]), "keys.json").join()).toMatch(/may be a key/);
    expect(checkPublic(json({ draft: { hash: `${k} ${k}` } }), "tape").join()).toMatch(/may be a key/);
    expect(checkPublic(json({ keys: [k] }), "tape").join()).toMatch(/a list in keys.* may be a key/);
    // pack-argus-assay-6a3a10cf87: a 32-byte value used as an object key is a key, not a hash field.
    expect(checkPublic(json({ [`0x${"ab".repeat(32)}`]: "x" }), "tape").join()).toMatch(/object key.*may be a key/);
    // An inherited name (`constructor`) must not throw when it is looked up on the hash table.
    expect(checkPublic(json({ constructor: k }), "tape").join()).toMatch(/"constructor" in tape.* may be a key/);
  });

  // pack-argus-assay-2880ce53f0: the bytes that were checked are the bytes that get published.
  it("keeps the checked image bytes after the file on disk changes", () => {
    const maker = readFileSync(fileURLToPath(new URL("../../../scripts/make_tape.mjs", import.meta.url)), "utf8");
    expect(maker).not.toMatch(/cpSync\(/);
    expect(maker).toMatch(/for \(const \[rel, buf\] of copies\)/);
    const dir = mkdtempSync(join(tmpdir(), "assay-tape-"));
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    try {
      writeFileSync(join(dir, "health.json"), '{"version":"t"}\n');
      writeFileSync(join(dir, "drafts.json"), '{"items":[]}\n');
      writeFileSync(join(dir, "samples.json"), '{"items":[]}\n');
      writeFileSync(join(dir, "frames.json"), "[]\n");
      writeFileSync(join(dir, "templates.json"), "[]\n");
      writeFileSync(join(dir, "bios.json"), "[]\n");
      writeFileSync(join(dir, "dot.png"), png);
      const tape = buildTape(dir) as { copies?: Map<string, Buffer> };
      expect(tape.copies).toBeInstanceOf(Map);
      expect(Buffer.compare(tape.copies!.get("dot.png")!, png)).toBe(0);
      writeFileSync(join(dir, "dot.png"), Buffer.from("changed-after-the-check"));
      expect(Buffer.compare(tape.copies!.get("dot.png")!, png)).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // pack-argus-assay-f300170f72: the scan reads the whole file, so nothing rides after IEND, a scan or EOI unread.
  it("refuses an image with bytes it can't read to the end: after IEND or EOI, or a chunk past the end", () => {
    const png = readFileSync(join(FIXTURE, "drafts", tape().drafts[0].id, "image.png"));
    const text = Buffer.from("prompt\0a lighthouse at dusk", "latin1");
    const chunk = Buffer.concat([Buffer.alloc(4), Buffer.from("tEXt"), text, Buffer.alloc(4)]);
    chunk.writeUInt32BE(text.length, 0);
    // A tEXt chunk after IEND, or raw bytes there, are refused.
    expect(checkBinary(Buffer.concat([png, chunk]), "x.png").join()).toMatch(/can't read this PNG to its end/);
    expect(checkBinary(Buffer.concat([png, text]), "x.png").join()).toMatch(/can't read this PNG to its end/);
    // A chunk length that runs past the end no longer ends the walk quietly.
    const long = Buffer.from(png);
    long.writeUInt32BE(0x7fffffff, 8);
    expect(checkBinary(long, "x.png").join()).toMatch(/can't read this PNG to its end/);
    expect(checkBinary(png.subarray(0, png.length - 12), "x.png").join()).toMatch(/can't read this PNG to its end/);

    const jpg = readFileSync(join(FIXTURE, tape().files.find((f) => f.endsWith(".jpg"))!));
    // A comment segment after EOI, or after the scan before EOI, or trailing bytes: all refused.
    const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, text.length + 2]), text]);
    expect(checkBinary(Buffer.concat([jpg, com]), "x.jpg").join()).toMatch(/can't read this JPEG to its end/);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, -2), com, jpg.subarray(-2)]), "x.jpg").join()).toMatch(/a comment \(COM\)/);
    expect(checkBinary(Buffer.concat([jpg, text]), "x.jpg").join()).toMatch(/can't read this JPEG to its end/);
    expect(checkBinary(jpg.subarray(0, -2), "x.jpg").join()).toMatch(/can't read this JPEG to its end/);
  });

  it("refuses an image that carries text metadata, and a font name that isn't public", () => {
    const png = readFileSync(join(FIXTURE, "drafts", tape().drafts[0].id, "image.png"));
    expect(checkBinary(png, "x.png")).toEqual([]);
    // A tEXt chunk, as a ComfyUI render carries its prompt and workflow, just after IHDR.
    const text = Buffer.from("prompt\0a lighthouse at dusk", "latin1");
    const chunk = Buffer.concat([Buffer.alloc(4), Buffer.from("tEXt"), text, Buffer.alloc(4)]);
    chunk.writeUInt32BE(text.length, 0);
    expect(checkBinary(Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]), "x.png")[0]).toMatch(/tEXt chunk/);

    const jpg = readFileSync(join(FIXTURE, tape().files.find((f) => f.endsWith(".jpg"))!));
    expect(checkBinary(jpg, "x.jpg")).toEqual([]);
    const exif = Buffer.from([0xff, 0xe1, 0x00, 0x08, ...Buffer.from("Exif\0\0")]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/EXIF or XMP/);
    // pack-argus-assay-5751c109c0: a segment or chunk the old denylist did not name is refused too.
    const app12 = Buffer.from([0xff, 0xec, 0x00, 0x07, ...Buffer.from("Ducky")]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), app12, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/APP12/);
    // pack-argus-assay-563d0d1d84: APP0 and APP14 are checked by identifier and size (no JFXX, thumbnails, or arbitrary payloads).
    const jfxx = Buffer.from([0xff, 0xe0, 0x00, 0x09, ...Buffer.from("JFXX\0\x10\x00")]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), jfxx, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/APP0/);
    const jfifThumb = Buffer.from([
      0xff, 0xe0, 0x00, 0x13,
      ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 1, 1, 0xaa, 0xbb, 0xcc,
    ]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), jfifThumb, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/APP0/);
    const jfifTrailing = Buffer.from([
      0xff, 0xe0, 0x00, 0x14,
      ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0, ...Buffer.from("note"),
    ]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), jfifTrailing, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/APP0/);
    const badApp14 = Buffer.from([0xff, 0xee, 0x00, 0x08, ...Buffer.from("SECRET")]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), badApp14, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/APP14/);
    const longAdobe = Buffer.from([0xff, 0xee, 0x00, 0x12, ...Buffer.from("Adobe"), 0, 100, 0, 0, 0, 0, 0, ...Buffer.from("note")]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), longAdobe, jpg.subarray(2)]), "x.jpg")[0]).toMatch(/APP14/);
    const validAdobe = Buffer.from([0xff, 0xee, 0x00, 0x0e, ...Buffer.from("Adobe"), 0, 100, 0, 0, 0, 0, 0]);
    expect(checkBinary(Buffer.concat([jpg.subarray(0, 2), validAdobe, jpg.subarray(2)]), "x.jpg")).toEqual([]);
    const cabx = Buffer.concat([Buffer.alloc(4), Buffer.from("caBX"), Buffer.from("c2pa"), Buffer.alloc(4)]);
    cabx.writeUInt32BE(4, 0);
    expect(checkBinary(Buffer.concat([png.subarray(0, 33), cabx, png.subarray(33)]), "x.png")[0]).toMatch(/caBX chunk/);

    // A one-table sfnt whose only name (UTF-16BE) is a home path.
    const name = Buffer.from("/home/someone/fonts", "utf16le").swap16();
    const font = Buffer.alloc(12 + 16 + 18 + name.length);
    font.writeUInt32BE(0x00010000, 0); // sfnt version: TrueType
    font.writeUInt16BE(1, 4);
    font.write("name", 12, "latin1");
    font.writeUInt32BE(28, 20);
    font.writeUInt16BE(1, 30); // count
    font.writeUInt16BE(18, 32); // strings start
    font.writeUInt16BE(3, 34); // platform: Windows
    font.writeUInt16BE(name.length, 42);
    name.copy(font, 46);
    expect(checkBinary(font, "x.ttf")[0]).toMatch(/home path/);
    for (const f of tape().files.filter((f) => f.endsWith(".ttf"))) expect(checkBinary(readFileSync(join(FIXTURE, f)), f)).toEqual([]);
    // pack-argus-assay-46b7bb51b1: a WOFF's tables are compressed and it may carry a metadata block; the gate can't
    // read it, so it refuses it rather than publish it unchecked.
    expect(checkBinary(Buffer.from("wOF2\0\0\0\0"), "x.woff2")[0]).toMatch(/can't check this file/);
    expect(checkBinary(Buffer.from("wOFF\0\0\0\0"), "x.woff")[0]).toMatch(/can't check this file/);
    // pack-argus-assay-08a7334d05: the checker goes by magic, not extension. A WOFF, WOFF2 or TTC renamed .ttf, an
    // sfnt with no name table, and a truncated one are all refused rather than read as having no names.
    for (const magic of ["wOFF", "wOF2", "ttcf"]) {
      const renamed = Buffer.from(font);
      renamed.write(magic, 0, "latin1");
      expect(checkBinary(renamed, "x.ttf"), magic).toEqual([expect.stringMatching(/can't check this file/)]);
    }
    const otto = Buffer.from(font);
    otto.write("OTTO", 0, "latin1");
    expect(checkBinary(otto, "x.otf")[0]).toMatch(/home path/);
    const nameless = Buffer.from(font);
    nameless.write("glyf", 12, "latin1");
    expect(checkBinary(nameless, "x.ttf")).toEqual([expect.stringMatching(/can't read this font's name table/)]);
    expect(checkBinary(font.subarray(0, 32), "x.ttf")).toEqual([expect.stringMatching(/can't read this font's name table/)]);
  });

  it("runs as a script from a checkout whose path a file URL escapes", () => {
    // pack-argus-assay-1d05bb8779: under "assay tape #", import.meta.url is percent-encoded and argv[1] isn't.
    const dir = mkdtempSync(join(tmpdir(), "assay tape #"));
    try {
      cpSync(fileURLToPath(new URL("../../../scripts", import.meta.url)), join(dir, "scripts"), { recursive: true });
      const out = join(dir, "out");
      execFileSync(process.execPath, [join(dir, "scripts", "make_tape.mjs"), "--fixture", FIXTURE, "--out", out], { encoding: "utf8" });
      expect(JSON.parse(readFileSync(join(out, "tape.json"), "utf8")).provenance.kind).toBe("recorded");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a provenance note that isn't public (it comes from no fixture file)", () => {
    expect(() => buildTape(FIXTURE, { note: "recorded from /home/someone/argus" })).toThrow(/tape: looks like a home path/);
    expect(() => buildTape(FIXTURE, { note: "recorded on 192.168.1.20" })).toThrow(/tape: looks like a LAN address/);
  });

  it("refuses a symbolic link in the fixture rather than following it", () => {
    const copy = mkdtempSync(join(tmpdir(), "assay-tape-"));
    try {
      writeFileSync(join(copy, "health.json"), "{}");
      symlinkSync(copy, join(copy, "loop"));
      expect(() => buildTape(copy)).toThrow(/symbolic link in the fixture/);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("refuses a fixture image with text metadata", () => {
    const copy = mkdtempSync(join(tmpdir(), "assay-tape-"));
    try {
      cpSync(FIXTURE, copy, { recursive: true });
      const at = join(copy, "drafts", tape().drafts[0].id, "image.png");
      const png = readFileSync(at);
      const chunk = Buffer.from("\0\0\0\x08tEXtworkflow\0\0\0\0", "latin1");
      writeFileSync(at, Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]));
      expect(() => buildTape(copy)).toThrow(/image\.png: carries a tEXt chunk/);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("has a distinct bio on every card, filling its box", () => {
    const t = tape();
    // Every card has one (a teaser draft has a quote, not a bio).
    const cards = t.drafts.filter((d) => isCard(d.draft));
    const bios = [...cards.map((d) => d.draft.bio?.text), ...t.samples.flatMap((j) => (j.items ?? []).map((it) => it.bio))];
    expect(bios.length).toBe(cards.length + t.samples.reduce((n, j) => n + (j.items ?? []).length, 0));
    for (const b of bios) expect(b).toBeTruthy();
    expect(new Set(bios).size).toBe(bios.length);
    for (const d of cards) {
      const lines = t.layouts[d.id].slots.bio.lines.length;
      expect(lines).toBeGreaterThanOrEqual(3);
      expect(lines).toBeLessThanOrEqual(4);
    }
  });

  it("refuses a bio that is too short, too long, shrunk or shared with another card", () => {
    const slot = { size: 38, height: 318, line_spacing: 1.1 };
    const at = (n: number, size = 38) => ({ size, ascent: 37, descent: 14, lines: Array.from({ length: n }, () => ({ text: "", x: 0, y: 0 })) });
    const filler = (n: number) => "Moss Warden " + "tends the quiet garden ".repeat(20).slice(0, n - 12);
    const ok = { where: "a", name: "Moss Warden", text: filler(185), layout: at(4), slot };
    expect(checkBios([ok])).toEqual([]);
    expect(checkBios([{ ...ok, text: filler(120) }])[0]).toMatch(/120 characters/);
    expect(checkBios([{ ...ok, text: filler(BIO_FIT.max_chars + 1) }])[0]).toMatch(/characters/);
    expect(checkBios([{ ...ok, layout: at(2) }])[0]).toMatch(/fills 34%/);
    expect(checkBios([{ ...ok, layout: at(5) }])[0]).toMatch(/fills 86%/);
    expect(checkBios([{ ...ok, layout: at(6, 30) }])[0]).toMatch(/shrinks to 30 px/);
    const a = "Moss Warden keeps a lantern lit for travellers who have not yet set out, and hums.";
    const b = "Ash Piper keeps a lantern lit for travellers who have not yet set out, and naps.";
    const fit = { ...BIO_FIT, min_chars: 0, banned_words: [], banned_marks: [], last_sentence_words: 0 }; // each rule below is tried on its own
    expect(checkBios([{ where: "a", name: "Moss Warden", text: a }, { where: "b", name: "Ash Piper", text: b }], fit)[0]).toMatch(/share "keeps a lantern lit for travellers"/);
    const dancing = { where: "d", name: "Ash Piper", text: "Ash Piper hums, fingers dancing like sparks on the strings." };
    const dance = { where: "e", name: "Moss Warden", text: "Moss Warden digs; trowels dance like sparks in the beds." };
    expect(checkBios([dancing, dance], fit)[0]).toMatch(/simile "fingers dancing like"|simile "dancing like sparks"/);
    expect(checkBios([{ where: "f", name: "Moss Warden", text: "In the garden Moss Warden digs." }], { ...fit, banned_openings: ["in"] })[0]).toMatch(/opens with "in"/);
    const twin = { where: "g", name: "Ash Piper", text: "At dawn Ash Piper sings to the river." };
    expect(checkBios([twin, { where: "h", name: "Moss Warden", text: "At dawn Moss Warden waters the beans." }], fit)[0]).toMatch(/open alike \("at dawn"\)/);
    expect(checkBios([{ where: "i", name: "Ash Piper", gender: "female", text: "Ash Piper sings; they never miss." }], fit)[0]).toMatch(/says "they" of a female/);
    expect(checkBios([{ where: "j", name: "Ash Piper", text: "Ash Piper hums like a bee and sleeps like a log." }], { ...fit, max_similes: 1 })[0]).toMatch(/2 "like" similes/);
    const moon = { where: "k", name: "Ash Piper", text: "Ash Piper's scales shimmer like moonlit snow." };
    expect(checkBios([moon, { where: "l", name: "Moss Warden", text: "Rakes glint like moonlit dew for Moss Warden." }], fit)[0]).toMatch(/compare "like moonlit/);
    const byName = ["Ash Piper sings.", "Ash Piper digs.", "Ash Piper naps."].map((text, n) => ({ where: `m${n}`, name: "Ash Piper", text }));
    expect(checkBios(byName, { ...fit, name_openings: 2 })[0]).toMatch(/3 bios open with the card's name, over 2/);
    expect(checkBios([{ where: "n", name: "Ash Piper", text: "Ash Piper hums while the reeds go dancing in the wind." }], { ...fit, banned_words: ["dance"] })[0]).toMatch(/stock word "dancing"/);
    expect(checkBios([{ where: "o", name: "Ash Piper", text: "Ash Piper tends the reeds by the river each dusk. Her odd habit?" }], { ...fit, last_sentence_words: 4 })[0]).toMatch(/ends on a fragment \("Her odd habit\?"\)/);
    expect(checkBios([{ where: "p", name: "Ash Piper", text: "Reeds whisper... Ash Piper listens to them all night long." }], { ...fit, banned_marks: ["..."] })[0]).toMatch(/uses "\.\.\."/);
    expect(checkBios([{ where: "q", name: "Ash Piper", text: "Ash Piper hums while a dancer twirls past the reeds." }], { ...fit, banned_words: ["dance"] })[0]).toMatch(/stock word "dancer"/);
    expect(checkBios([{ where: "r", name: "Ash Piper", text: "Reeds sway by the river all night long." }], fit)[0]).toMatch(/names the card 0 times/);
    expect(checkBios([{ where: "s", name: "Ash Piper", text: 'Ash Piper waves and calls "Goodnight, reeds.' }], fit)[0]).toMatch(/quotation open/);
    // Five words in common is allowed, and the names don't count.
    const c = "Nightly, Ash Piper keeps a lantern lit for nobody in particular.";
    expect(checkBios([{ where: "a", name: "Moss Warden", text: a }, { where: "c", name: "Ash Piper", text: c }], fit)).toEqual([]);
  });

  it("rejects a tape whose paths climb out of it", () => {
    expect(() => parseTape({ ...tape(), files: ["../secret.png"] })).toThrow(/not a tape path/);
  });

  it("allows only plain relative paths: no URL, backslash or encoded dot gets out (pack-argus-assay-e8b12991fe)", () => {
    for (const f of [
      "https://evil.example/x.png",
      "//evil.example/x.png",
      "javascript:alert(1)",
      "..\\..\\secret",
      "drafts\\..\\..\\secret",
      "%2e%2e/x",
      ".%2e/x",
      "drafts/%2E%2E/x.png",
      "drafts/./x.png",
      "drafts/../x.png",
      "",
    ]) {
      expect(() => parseTape({ ...tape(), files: [...tape().files, f] }), JSON.stringify(f)).toThrow(/not a tape path/);
    }
    // Every path the recorded fixture makes still passes.
    expect(() => parseTape(tape())).not.toThrow();
  });
});

describe("the in-browser argus-mint", () => {
  it("offers the demo owner and turns off what needs a GPU", () => {
    const health = mint().get("/health").body as { mock: boolean; capabilities: Record<string, boolean> };
    expect(health.mock).toBe(true);
    expect(health.capabilities.create_drafts).toBe(false);
    expect(health.capabilities.sample).toBe(false);
    expect(health.capabilities.moderate).toBe(true);
  });

  it("walks a pending draft through both reviews to published", () => {
    const m = mint();
    const published = (m.get("/drafts?status=published").body as DraftList).items.length;
    const id = draftIn(m, "pending").id;
    let d = m.post(`/drafts/${id}/review`, { role: "moderator", approve: true, by: "mod", note: "" }).body as DraftDetail;
    expect(d.awaiting).toEqual(["owner"]);
    expect(m.post(`/drafts/${id}/review`, { role: "moderator", approve: true, by: "mod" }).status).toBe(409);
    d = m.post(`/drafts/${id}/review`, { role: "owner", approve: true, message: "m", signature: "0xdemo" }).body as DraftDetail;
    expect(d.status).toBe("approved");
    expect(d.draft.reviews?.at(-1)?.by).toBe(d.draft.to);
    d = m.post(`/drafts/${id}/publish`, {}).body as DraftDetail;
    expect(d.status).toBe("published");
    expect((d.published?.metadata as { name: string }).name).toBe(d.draft.name);
    expect((m.get("/drafts?status=published").body as DraftList).items).toHaveLength(published + 1);
  });

  it("answers with copies, so the page never holds the state", () => {
    const m = mint();
    const id = draftIn(m, "pending").id;
    const first = m.get(`/drafts/${id}`).body as DraftDetail;
    first.status = "published";
    expect((m.get(`/drafts/${id}`).body as DraftDetail).status).toBe("pending");
  });

  it("records the owner's edit and asks for both approvals again", () => {
    const m = mint();
    const id = draftIn(m, "approved").id;
    const d = m.post(`/drafts/${id}/edit`, { name: "Renamed", message: "m", signature: "0xdemo" }).body as DraftDetail;
    expect(d.status).toBe("pending");
    expect(d.awaiting).toEqual(["moderator", "owner"]);
    expect(d.draft.edits?.at(-1)?.fields).toEqual(["name"]);
    expect(m.post(`/drafts/${id}/edit`, { name: "Renamed" }).status).toBe(409);
  });

  it("lays out text from the recording, or approximately", () => {
    const m = mint();
    const t = tape();
    // The frame the recorded layout's draft is on: a recording is keyed by frame, so another frame's would differ.
    const [id, layoutOf] = Object.entries(t.layouts)[0];
    const frame = t.drafts.find((d) => d.id === id)!.draft.frame!;
    const recorded = layoutOf.slots.name;
    const name = recorded.lines.map((l) => l.text).join(" ");
    const layout = m.post(`/frames/${frame.id}/${frame.version}/layout`, { texts: { name, class: "Something new" } }).body as {
      slots: Record<string, { lines: unknown[] }>;
    };
    expect(layout.slots.name).toEqual(recorded);
    expect(layout.slots.class.lines).toHaveLength(1);
  });

  it("keeps a recorded layout on the frame it was measured for", () => {
    // pack-argus-assay-69fbdc0c93: a cache keyed only by slot and text handed one frame's lines to another.
    const box = { x: 10, y: 20, width: 400, height: 80, size: 40, align: "left" as const, font: "fonts/Test.ttf" };
    const placed = (x: number, font: string) => ({
      font, size: 20, ascent: 16, descent: 4, effects: { shadow: 1, outline: 1, glow: 2 }, lines: [{ text: "Same words", x, y: 30 }],
    });
    const draft = (id: string, frameId: string, version: number) => ({
      id, status: "pending" as const, awaiting: [] as string[], draft: { frame: { id: frameId, version, hash: "h" } },
    });
    const frame = (id: string, version: number) => ({
      width: 969, height: 1352, file: "f", hash: "h", frame: { id, version, status: "approved", texts: { quote: { ...box } } },
    });
    const m = new DemoMint({
      health: { capabilities: {} },
      drafts: [
        draft("aaaaaaaaaaaaaaaa", "card-a", 1),
        draft("bbbbbbbbbbbbbbbb", "card-b", 1),
        draft("cccccccccccccccc", "card-a", 2),
      ],
      layouts: {
        aaaaaaaaaaaaaaaa: { width: 969, height: 1352, slots: { quote: placed(11, "fonts/A.ttf") } },
        bbbbbbbbbbbbbbbb: { width: 969, height: 1352, slots: { quote: placed(77, "fonts/B.ttf") } },
        cccccccccccccccc: { width: 969, height: 1352, slots: { quote: placed(5, "fonts/A2.ttf") } },
      },
      frames: [frame("card-a", 1), frame("card-b", 1), frame("card-a", 2), frame("card-c", 1)],
    } as unknown as Tape);
    const quote = (id: string, version: number, text: string) => {
      const res = m.post(`/frames/${id}/${version}/layout`, { texts: { quote: text } });
      expect(res.status).toBe(200);
      return (res.body as { slots: { quote: { font: string | null; lines: { x: number }[] } } }).slots.quote;
    };
    expect(quote("card-a", 1, "Same words")).toMatchObject({ font: "fonts/A.ttf", lines: [{ x: 11 }] });
    expect(quote("card-b", 1, "Same   words")).toMatchObject({ font: "fonts/B.ttf", lines: [{ x: 77 }] });
    expect(quote("card-a", 2, "Same words")).toMatchObject({ font: "fonts/A2.ttf", lines: [{ x: 5 }] });
    // No recording for this frame: approximate from its box, rather than reuse another frame's lines.
    expect(quote("card-c", 1, "Same words")).toMatchObject({ font: "fonts/Test.ttf", lines: [{ x: 10 }] });
  });

  it("keeps catalogue decisions, and refuses the writes that need a GPU", () => {
    const m = mint();
    const draft = tape().templates.find((e) => e.template.status === "draft")!.template;
    expect(m.post(`/templates/${draft.id}/${draft.version}/review`, { decision: "approve", by: "me" }).status).toBe(200);
    expect((m.get("/templates").body as { template: { version: number; status: string } }[]).find((e) => e.template.version === draft.version)?.template.status).toBe("approved");
    expect(m.post("/drafts", {}).status).toBe(503);
    expect(m.post("/samples", {}).status).toBe(503);
    expect(m.post("/frames/card-green/1/preview", {}).status).toBe(503);
  });

  it("refuses a catalogue decision that isn't approve or retire, and changes nothing (pack-argus-assay-4f0b55d668)", () => {
    const m = mint();
    const draft = tape().templates.find((e) => e.template.status === "draft")!.template;
    for (const decision of [undefined, "reject", "Approve", ""]) {
      expect(m.post(`/templates/${draft.id}/${draft.version}/review`, { decision, by: "me" }).status, String(decision)).toBe(422);
    }
    expect((m.get("/templates").body as { template: { version: number; status: string } }[]).find((e) => e.template.version === draft.version)?.template.status).toBe("draft");
  });
});

describe("teaser projects in the static demo", () => {
  it("serves the recorded projects to read, and writes none of their files", () => {
    const m = mint();
    expect((m.get("/projects").body as { projects: unknown[] }).projects).toEqual(tape().projects.projects);
    for (const p of tape().project_details) expect(m.get(`/projects/${p.id}`).body).toEqual(p);
    expect(m.get("/projects/nope").status).toBe(404);
    expect(m.post("/projects/example-teasers/files/line/x/1", { doc: {} }).status).toBe(503);
    expect(m.post("/projects/example-teasers/files/line/x/1/review", { decision: "approve", by: "me" }).status).toBe(503);
  });

  // pack-argus-assay-7cebd4016a: a layers entry recorded before training existed has no training map.
  it("answers 404, not a throw, when a project's layers have no training map", () => {
    const t = tape();
    const layers = t.project_layers["example-teasers"];
    const bare = { ...t, project_layers: { "example-teasers": { backgrounds: layers.backgrounds, tracker: layers.tracker } } } as unknown as Tape;
    const m = new DemoMint(bare);
    const res = m.get("/projects/example-teasers/identities/keeper/1/training");
    expect(res.status).toBe(404);
    expect(String((res.body as { detail: string }).detail)).toMatch(/wasn't recorded|training view/);
  });
});

describe("the client's static branch", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("reads only the tape, and points images at it", async () => {
    vi.stubEnv("NEXT_PUBLIC_ASSAY_STATIC", "1");
    const t = tape();
    const fetch = vi.fn(async (url: string) => {
      expect(url).toBe("/data-tape/tape.json");
      return new Response(JSON.stringify(t));
    });
    vi.stubGlobal("fetch", fetch);
    const api = await import("./api");
    const list = await api.getDrafts();
    expect(list.items).toHaveLength(t.drafts.length);
    const id = list.items.find((d) => isCard(d) && d.awaiting.includes("moderator"))!.id;
    await api.moderatorReview(id, true, "me", "");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(api.draftImage(id, "image", "abc")).toBe(`/data-tape/drafts/${id}/image.png`);
    expect(api.libraryImage("000-x", 640)).toBe("/data-tape/library/000-x.jpg");
    await expect(api.createDraft({ template: { id: "t", version: 1 }, name: "A", to: "0x0", asset: "a" })).rejects.toBeInstanceOf(api.CapabilityRefused);
    await expect(api.previewFrame("card-green", 1, {}, "x", null, {})).rejects.toThrow(/not in this demo/);
    // A teaser's layers: images from the tape, every write refused before the wire (the demo's /health turns them off).
    expect(api.backgroundImage("example-teasers", "lamp-room-v1-01")).toBe("/data-tape/projects/example-teasers/backgrounds/lamp-room-v1-01.png");
    expect(api.trainingCandidate("example-teasers", "keeper", 1, 3)).toBe("/data-tape/projects/example-teasers/training/keeper-v1/3.png");
    await expect(api.fetchTrainingCandidate("example-teasers", "keeper", 1, 3)).rejects.toThrow(/reads its candidates from the tape/);
    for (const write of [
      () => api.startBackgrounds("example-teasers", "lamp-room", 1),
      () => api.reviewBackground("example-teasers", "lamp-room-v1-01", "approve", "me", ""),
      () => api.makeTeaserDraft("example-teasers", "T1", "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"),
      () => api.startTrainingStep("example-teasers", "keeper", 1, "candidates"),
      () => api.rerunIdentityCheck(id),
    ])
      await expect(write()).rejects.toBeInstanceOf(api.CapabilityRefused);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

// pack-argus-assay-17e4d02f23: on a Node with recursive readdir but no Dirent.parentPath (18.17-18.19, 20.1-20.11),
// check-static still reads the export and reports its problems, rather than crash in path.join.
describe("check-static on an older Node", () => {
  it("lists the export's files from Dirent.path when Dirent.parentPath is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-check-static-"));
    try {
      const out = join(dir, "out");
      mkdirSync(out);
      writeFileSync(join(out, "index.html"), "<html><body></body></html>");
      // Node 20.1-20.11's Dirent: `path`, no `parentPath`.
      const preload = join(dir, "old-dirent.mjs");
      writeFileSync(
        preload,
        [
          'import fs from "node:fs";',
          'import { syncBuiltinESMExports } from "node:module";',
          "const readdirSync = fs.readdirSync;",
          "fs.readdirSync = (...a) => readdirSync(...a).map((e) => {",
          '  if (e && typeof e === "object" && "parentPath" in e) { const at = e.parentPath; delete e.parentPath; e.path = at; }',
          "  return e;",
          "});",
          "syncBuiltinESMExports();",
        ].join("\n"),
      );
      const script = fileURLToPath(new URL("../../scripts/check-static.mjs", import.meta.url));
      const run = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, script, out], { encoding: "utf8" });
      expect(run.stderr).not.toContain("ERR_INVALID_ARG_TYPE");
      expect(run.stderr).toContain("index.html has no CSP <meta>");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the tape's paths", () => {
  it("refuses a project id that is not one path segment", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-projects-"));
    try {
      writeFileSync(join(dir, "projects.json"), JSON.stringify({ projects: [{ id: "../x" }] }));
      expect(() => projectsOf(dir)).toThrow(/safe path segment/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses an --out with no value, and will not wipe the repo", () => {
    const script = fileURLToPath(new URL("../../../scripts/make_tape.mjs", import.meta.url));
    const run = spawnSync(process.execPath, [script, "--out"], { encoding: "utf8" });
    expect(run.status).not.toBe(0);
    expect(`${run.stdout}${run.stderr}`).toMatch(/--out needs a value/);
    const src = readFileSync(script, "utf8");
    expect(src).toMatch(/refusing to wipe/);
    expect(src).toMatch(/refuseOutput\(out, fixture, ROOT\)/);
  });

  // pack-argus-assay-3866c46934: refuseOutput must also refuse wiping any directory inside the fixture.
  it("refuses an --out inside the fixture, the fixture itself, the repo, or an ancestor", () => {
    const repo = mkdtempSync(join(tmpdir(), "assay-refuse-"));
    try {
      const fix = join(repo, "fixture");
      for (const bad of [join(fix, "drafts"), join(fix, "a", "b"), "/", fix, repo]) {
        expect(() => refuseOutput(bad, fix, repo), bad).toThrow(/refusing to wipe/);
      }
      expect(() => refuseOutput(join(repo, "web", "public", "data-tape"), fix, repo)).not.toThrow();
      expect(() => refuseOutput(`${fix}-tape`, fix, repo)).not.toThrow();
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  // pack-argus-assay-aadb92207b: draft, sample, layout, and frame ids must be safe path segments inside the fixture.
  it("refuses traversal ids in drafts, layouts, samples, and frames", () => {
    expect(() => frameDir("../x", 1)).toThrow(/safe path segment/);
    expect(() => frameDir("card-green", "../1")).toThrow(/safe path segment/);
    expect(frameDir("card-green", 1)).toBe("frames/card-green/1");
    expect(frameDir("example-teasers/harbour-feed", 1)).toBe("frames/example-teasers/harbour-feed/1");

    const base = mkdtempSync(join(tmpdir(), "assay-traverse-"));
    try {
      const outside = join(base, "secret.json");
      writeFileSync(outside, JSON.stringify({ id: "secret", draft: { created_at: "2026-01-01T00:00:00Z", name: "x" } }));

      const makeCopy = () => {
        const dir = mkdtempSync(join(base, "fix-"));
        cpSync(FIXTURE, dir, { recursive: true });
        return dir;
      };

      const d1 = makeCopy();
      const draftsList = JSON.parse(readFileSync(join(d1, "drafts.json"), "utf8"));
      draftsList.items.unshift({ id: "../../secret" });
      writeFileSync(join(d1, "drafts.json"), JSON.stringify(draftsList));
      expect(() => buildTape(d1)).toThrow(/safe path segment/);

      const d2 = makeCopy();
      const firstId = JSON.parse(readFileSync(join(d2, "drafts.json"), "utf8")).items[0].id;
      const detailPath = join(d2, "drafts", `${firstId}.json`);
      const detail = JSON.parse(readFileSync(detailPath, "utf8"));
      detail.id = "../outside";
      writeFileSync(detailPath, JSON.stringify(detail));
      expect(() => buildTape(d2)).toThrow(/safe path segment/);

      const d3 = makeCopy();
      const samplesList = JSON.parse(readFileSync(join(d3, "samples.json"), "utf8"));
      samplesList.items.unshift({ id: "../../secret" });
      writeFileSync(join(d3, "samples.json"), JSON.stringify(samplesList));
      expect(() => buildTape(d3)).toThrow(/safe path segment/);

      const d4 = makeCopy();
      const framesList = JSON.parse(readFileSync(join(d4, "frames.json"), "utf8"));
      framesList[0].frame.id = "../escape";
      writeFileSync(join(d4, "frames.json"), JSON.stringify(framesList));
      expect(() => buildTape(d4)).toThrow(/safe path segment/);

      const d5 = makeCopy();
      const framesList2 = JSON.parse(readFileSync(join(d5, "frames.json"), "utf8"));
      framesList2[0].frame.version = "../1";
      writeFileSync(join(d5, "frames.json"), JSON.stringify(framesList2));
      expect(() => buildTape(d5)).toThrow(/safe path segment/);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});
