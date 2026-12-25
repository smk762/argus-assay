#!/usr/bin/env node
// Make the static demo's data tape from fixture/ (argus-mint's recorded API responses, from its
// scripts/api_fixture.py), so `make pages` can serve assay with no argus-mint behind it.
//
//   node scripts/make_tape.mjs [--fixture fixture] [--out web/public/data-tape] [--kind sample|recorded] [--note "..."]
//
// Writes <out>/tape.json (every JSON response in one file, read by web/src/lib/tape.ts) and copies
// the images and fonts beside it under the fixture's own paths. The tape is public, so before
// writing anything it refuses:
//   - any 0x address that isn't on ADDRESSES below, each with the reason it may be shown
//   - anything that looks like a key, token, RPC URL, LAN address, internal hostname or home path
//   - an image carrying metadata outside a small allowlist (checkBinary: PNG chunks other than the image
//     itself and a few colour chunks; a JPEG APPn other than JFIF, an ICC profile or Adobe APP14), and
//     the above in a font's names
// It also refuses a bio that doesn't fill its card's bio box, or that repeats another card's
// (checkBios; the numbers are scripts/bio_fit.json's). The fixture's provenance.json, written by
// scripts/record_demo.py, gives the tape's kind (sample or recorded) and note; the flags override it.
// docs/demo-recording.md says how the fixture is recorded.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readLayers } from "./mock_teasers.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("-")) {
    console.error(`make_tape: ${name} needs a value`);
    process.exit(1);
  }
  return value;
};
const fixture = resolve(ROOT, opt("--fixture", "fixture"));
const out = resolve(ROOT, opt("--out", "web/public/data-tape"));
const DEFAULT_NOTE =
  "argus-mint's recorded API fixture: art from files, canned bios, local (non-IPFS) CIDs, a throwaway owner wallet and Base Sepolia's chain id. Nothing was pinned or minted.";
const kind = opt("--kind", undefined);
const note = opt("--note", undefined);

/** How full a bio must be, and how much two may share: see the file's _what. */
export const BIO_FIT = JSON.parse(readFileSync(join(ROOT, "scripts", "bio_fit.json"), "utf8"));

/** Every address the tape may show, and why. Anything else stops the tape. */
export const ADDRESSES = {
  "0xcaa3573b5550870a5e15c47c650b8700d70a8fa7": "argus-mint's demo Card contract (Base Sepolia; argus-mint README, Live demo)",
  "0x70997970c51812dc3a010c7d01b50e0d17dc79c8": "the fixture's voucher signer: Anvil's public default account #1",
  "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc": "the fixture's owner: Anvil's public default account #2 (scripts/record_demo.py)",
};

/**
 * Things a public tape must never carry. Keys are caught by field name; a 32-byte value (0x + 64 hex, the shape of
 * a private key) is also refused unless it sits where argus-mint's wire puts a hash (HASH_AT; HASH_FIELD in text that
 * isn't JSON).
 */
const FORBIDDEN = [
  // By field name, so a bio that says "a secret shared" isn't taken for one. A name ending in key (signer_key,
  // signingKey), or pk, keystore or wallet, is a key's too (pack-argus-assay-1076f1e1f3).
  [/"[^"]*(?:private[_-]?key|mnemonic|seed[_-]?phrase|secret|api[_-]?key|bearer|authorization|pinata|jwt|keystore|wallet)[^"]*"\s*:/i, "a key or token field"],
  // In any case (pack-argus-assay-a8df66587f): "SIGNER_KEY" and "PK" are a key's as much as "signer_key" and "pk".
  [/"(?:[^"]*[_-])?(?:pk|[a-z]*key)"\s*:/i, "a key field"],
  [/\bBearer\s+[A-Za-z0-9._~+/-]{8,}/, "a bearer token"],
  [/https?:\/\/[^"\s]*(alchemy|infura|quicknode|ankr|drpc|llamarpc)[^"\s]*/i, "an RPC URL"],
  [/\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/, "a LAN address"],
  [/\b[a-z0-9-]+\.(?:local|lan|internal|home)\b/i, "an internal hostname"],
  [/\/(?:home|Users)\/[^"\s/]+/, "a home path"],
];

/**
 * The fields whose 0x + 64-hex value is a hash or an id derived from one, as argus-mint's wire and the voucher name
 * them. Exact names (pack-argus-assay-c6720306e7): "signing_hash" or "private_key_hash" isn't a hash's field.
 * Text that isn't JSON (a fragment, a .md) is held to these names; JSON is held to HASH_AT.
 */
const HASH_FIELD = /^(?:(?:content|template|scene|identity)_?)?hash$|^asset_?id$/i;

/**
 * Where argus-mint's wire puts a hash (pack-argus-assay-6b46781593): each field with the key of the object holding it
 * (`templates[]` for an object in the templates list). A hash's name is not enough, since a key written as
 * `"wallet": {"hash": "0x<key>"}` would pass on it; a 32-byte value anywhere else in a JSON file is refused. A
 * file's top level is named for the file (templates.json's list is `templates[]`).
 */
const HASH_AT = {
  hash: ["templates[]", "frames[]", "bios[]", "files[]", "ref", "frame", "bio", "identity", "line", "links", "project", "scene"],
  template_hash: ["request", "provenance"],
  scene_hash: ["sets[]"],
  asset_id: ["draft", "provenance", "voucher"],
  content_hash: ["voucher"],
  assetId: ["message"],
  contentHash: ["message"],
};
const BYTES32 = /0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/g;

/** Each 32-byte value in `json` that sits where no hash does (HASH_AT), as `"<field>" in <its object's key>`. */
function strayBytes32(json, root) {
  const stray = [];
  const visit = (v, field, parent) => {
    if (Array.isArray(v)) for (const x of v) visit(x, null, `${field ?? parent}[]`);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        // A 32-byte value used as a property name is never a hash field (pack-argus-assay-6a3a10cf87).
        for (const m of k.matchAll(BYTES32)) stray.push({ value: m[0], at: `an object key in ${field ?? parent}` });
        visit(x, k, field ?? parent);
      }
    else if (typeof v === "string")
      for (const m of v.matchAll(BYTES32)) {
        const at = field && Object.hasOwn(HASH_AT, field) && HASH_AT[field].includes(parent) && m[0] === v;
        if (!at) stray.push({ value: m[0], at: field ? `"${field}" in ${parent}` : `a list in ${parent}` });
      }
  };
  visit(json, null, root);
  return stray;
}

export function checkPublic(text, where) {
  const problems = [];
  // pack-argus-assay-1076f1e1f3: a private key is 0x + 64 hex, as a hash is, so only a hash's field may hold one.
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  if (json !== undefined && typeof json === "object") {
    const root = where.split(/[\\/]/).at(-1).replace(/\.json$/, "");
    for (const s of strayBytes32(json, root)) problems.push(`${where}: a 32-byte value (${s.value.slice(0, 10)}…) at ${s.at}, where argus-mint puts no hash: it may be a key`);
  } else
    for (const m of text.matchAll(BYTES32)) {
      const field = /"([^"]+)"\s*:\s*"$/.exec(text.slice(Math.max(0, m.index - 80), m.index))?.[1];
      if (!field || !HASH_FIELD.test(field)) problems.push(`${where}: a 32-byte value (${m[0].slice(0, 10)}…) under ${field ? `"${field}"` : "no field"}, which isn't a hash's: it may be a key`);
    }
  for (const m of text.matchAll(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g)) {
    if (!ADDRESSES[m[0].toLowerCase()]) problems.push(`${where}: address ${m[0]} is not on the allowlist (scripts/make_tape.mjs ADDRESSES)`);
  }
  for (const [re, what] of FORBIDDEN) if (re.test(text)) problems.push(`${where}: looks like ${what} (${text.match(re)[0]})`);
  return problems;
}

/**
 * PNG chunks the tape may publish. Anything else (tEXt, a private chunk, a C2PA manifest) can carry
 * text, so it is refused. Critical chunks are the image itself. tIME is a 7-byte timestamp, not text;
 * one fixture PNG carries it.
 */
const PNG_CRITICAL = new Set(["IHDR", "PLTE", "IDAT", "IEND"]);
const PNG_ALLOWED = new Set(["gAMA", "cHRM", "sRGB", "iCCP", "pHYs", "bKGD", "tRNS", "sBIT", "tIME"]);
const JPEG_TEXT = { 0xe1: "an EXIF or XMP segment (APP1)", 0xed: "an IPTC segment (APP13)", 0xfe: "a comment (COM)" };

/**
 * The problems in an image or font the tape copies as it is. An image may carry no text metadata at all (the
 * recorded renders carry none; stripping it would change the bytes their recorded hashes name). A font's name
 * table is text, so it gets checkPublic.
 */
export function checkBinary(buf, where) {
  const problems = [];
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    // pack-argus-assay-f300170f72: the walk covers the whole file. A chunk running past the end, or any byte after
    // IEND (which decoders ignore but the tape would still publish), is refused rather than left unread.
    let o = 8;
    let ended = false;
    while (!ended && o + 12 <= buf.length) {
      const end = o + 12 + buf.readUInt32BE(o);
      const type = buf.toString("latin1", o + 4, o + 8);
      if (end > buf.length) break;
      if (!PNG_CRITICAL.has(type) && !PNG_ALLOWED.has(type)) problems.push(`${where}: carries a ${type} chunk (not on the metadata allowlist); strip it before recording`);
      ended = type === "IEND";
      o = end;
    }
    if (!ended || o !== buf.length) problems.push(`${where}: the tape can't read this PNG to its end (a chunk past the end, no IEND, or bytes after it)`);
  } else if (buf[0] === 0xff && buf[1] === 0xd8) {
    // pack-argus-assay-f300170f72: past each scan (SOS) too, to EOI, which must end the file. A progressive JPEG has
    // several scans, with segments between them; trailing data after EOI is refused.
    let o = 2;
    let ended = false;
    while (!ended && o + 2 <= buf.length && buf[o] === 0xff) {
      const marker = buf[o + 1];
      if (marker === 0xff) {
        o += 1; // fill byte
        continue;
      }
      if (marker === 0xd9) {
        ended = true;
        o += 2;
        break;
      }
      if (o + 4 > buf.length) break;
      const end = o + 2 + buf.readUInt16BE(o + 2);
      if (end > buf.length) break;
      if (marker in JPEG_TEXT) problems.push(`${where}: carries ${JPEG_TEXT[marker]} (text metadata); strip it before recording`);
      else if (marker === 0xe0) {
        // pack-argus-assay-563d0d1d84: allow only a bare 14-byte JFIF APP0 header with no embedded thumbnail.
        const payloadLen = end - (o + 4);
        const label = buf.toString("latin1", o + 4, Math.min(end, o + 9));
        if (label !== "JFIF\0" || payloadLen !== 14 || buf[o + 16] !== 0 || buf[o + 17] !== 0) {
          problems.push(`${where}: carries a JPEG APP0 segment (${label.replace(/\0/g, "") || "metadata"}); strip it before recording`);
        }
      } else if (marker === 0xee) {
        // pack-argus-assay-563d0d1d84: allow only a standard 12-byte Adobe APP14 header.
        const payloadLen = end - (o + 4);
        const label = buf.toString("latin1", o + 4, Math.min(end, o + 9));
        if (label !== "Adobe" || payloadLen !== 12) {
          problems.push(`${where}: carries a JPEG APP14 segment (${label.replace(/\0/g, "") || "metadata"}); strip it before recording`);
        }
      } else if (marker >= 0xe0 && marker <= 0xef) {
        const label = buf.toString("latin1", o + 4, Math.min(end, o + 16));
        if (marker !== 0xe2 || !label.startsWith("ICC_PROFILE\0")) problems.push(`${where}: carries a JPEG APP${marker - 0xe0} segment (${label || "metadata"}); strip it before recording`);
      }
      o = end;
      if (marker === 0xda) {
        // Entropy-coded data, up to the next marker that isn't a stuffed 0x00 or a restart (RST0-7).
        while (o + 1 < buf.length && !(buf[o] === 0xff && buf[o + 1] !== 0x00 && !(buf[o + 1] >= 0xd0 && buf[o + 1] <= 0xd7))) o++;
        if (o + 1 >= buf.length) o = buf.length + 1; // no marker after the scan: no EOI
      }
    }
    if (!ended || o !== buf.length) problems.push(`${where}: the tape can't read this JPEG to its end (a segment past the end, no EOI, or bytes after it)`);
  } else if (SFNT.has(buf.toString("latin1", 0, 4))) {
    // pack-argus-assay-08a7334d05: by magic, not extension, so a WOFF, WOFF2 or TTC renamed .ttf isn't read as an
    // sfnt whose name table comes out empty. A font whose name table can't be read isn't published either.
    let names;
    try {
      names = fontNames(buf);
    } catch {
      names = null; // truncated: an offset runs past the end
    }
    if (!names) problems.push(`${where}: the tape can't read this font's name table; record a font that has one`);
    else for (const text of names) problems.push(...checkPublic(text, `${where} (name table)`));
  } else {
    // pack-argus-assay-46b7bb51b1: a WOFF/WOFF2 font (compressed tables, a metadata block) or anything else this
    // can't read would be published unchecked, so it isn't published.
    problems.push(`${where}: the tape can't check this file for metadata; record it as PNG, JPEG, TTF or OTF`);
  }
  return problems;
}

/** An sfnt font's first four bytes: TrueType (0x00010000 or 'true') or CFF ('OTTO'). WOFF, WOFF2 and TTC aren't. */
const SFNT = new Set(["\0\x01\0\0", "true", "OTTO"]);

/** The strings in an sfnt font's name table (UTF-16BE on Windows/Unicode platforms, else Latin-1), or null without one. */
function fontNames(buf) {
  const numTables = buf.readUInt16BE(4);
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + 16 * i;
    if (buf.toString("latin1", rec, rec + 4) !== "name") continue;
    const table = buf.readUInt32BE(rec + 8);
    const count = buf.readUInt16BE(table + 2);
    const strings = table + buf.readUInt16BE(table + 4);
    const names = [];
    for (let r = 0; r < count; r++) {
      const at = table + 6 + 12 * r;
      const platform = buf.readUInt16BE(at);
      const raw = buf.subarray(strings + buf.readUInt16BE(at + 10), strings + buf.readUInt16BE(at + 10) + buf.readUInt16BE(at + 8));
      names.push(platform === 0 || platform === 3 ? Buffer.from(raw).swap16().toString("utf16le") : raw.toString("latin1"));
    }
    return names;
  }
  return null;
}

/**
 * A spoiler can reach the tape only as a rule's number: argus-mint reports a hold as `spoiler_rules`, a list
 * of numbers, and never the list's terms. Any other key naming a spoiler, or a rule that isn't a number,
 * stops the tape (the spoiler file itself is private and never recorded).
 */
export function checkSpoilers(value, where, path = "") {
  const problems = [];
  if (Array.isArray(value)) value.forEach((v, i) => problems.push(...checkSpoilers(v, where, `${path}[${i}]`)));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const at = path ? `${path}.${k}` : k;
      if (/spoil/i.test(k) && k !== "spoiler_rules") problems.push(`${where}: ${at} names a spoiler; only spoiler_rules (numbers) may`);
      else if (k === "spoiler_rules" && !(Array.isArray(v) && v.every((n) => Number.isInteger(n) && n > 0)))
        problems.push(`${where}: ${at} must be rule numbers only`);
      else problems.push(...checkSpoilers(v, where, at));
    }
  }
  return problems;
}

const words = (text, name) => text.split(name).join(" ").toLowerCase().match(/[a-z0-9']+/g) ?? [];

/** A run of `n` words two bios share (their names left out), or null. */
export function sharedRun(a, nameA, b, nameB, n = BIO_FIT.shared_words) {
  const wa = words(a, nameA);
  const wb = words(b, nameB);
  const grams = new Set();
  for (let i = 0; i + n <= wb.length; i++) grams.add(wb.slice(i, i + n).join(" "));
  for (let i = 0; i + n <= wa.length; i++) if (grams.has(wa.slice(i, i + n).join(" "))) return wa.slice(i, i + n).join(" ");
  return null;
}

const SIMILE = new Set(["like", "as"]);
const stem = (w) => {
  if (SIMILE.has(w)) return w;
  for (const suffix of ["ing", "es", "ed", "s", "e"]) if (w.endsWith(suffix) && w.length - suffix.length >= 3) return w.slice(0, -suffix.length);
  return w;
};

/** A 3-word run around "like" or "as" two bios share, stemmed ("dance like sparks" = "dancing like sparks"), or null. */
export function sharedSimile(a, nameA, b, nameB) {
  const wa = words(a, nameA);
  const sa = wa.map(stem);
  const sb = words(b, nameB).map(stem);
  const grams = new Set();
  for (let i = 0; i + 3 <= sb.length; i++) if (sb.slice(i, i + 3).some((w) => SIMILE.has(w))) grams.add(sb.slice(i, i + 3).join(" "));
  for (let i = 0; i + 3 <= sa.length; i++)
    if (sa.slice(i, i + 3).some((w) => SIMILE.has(w)) && grams.has(sa.slice(i, i + 3).join(" "))) return wa.slice(i, i + 3).join(" ");
  return null;
}

/** What each "like" compares to: the next word that isn't an article, stemmed ("like moonlit snow": "moonlit"). */
const ARTICLES = new Set(["a", "an", "the"]);
const simileHeads = (text, name) => {
  const ws = words(text, name);
  const heads = new Set();
  ws.forEach((w, i) => {
    const next = ws.slice(i + 1, i + 3).filter((x) => !ARTICLES.has(x));
    if (w === "like" && next.length) heads.add(stem(next[0]));
  });
  return heads;
};

/** A bio uses only its card's gender's pronouns ("their" is left out: it is also plural). */
const PRONOUNS = {
  female: ["she", "her", "hers", "herself"],
  male: ["he", "him", "his", "himself"],
  "non-binary": ["they", "them", "themself", "themselves"],
};
const wrongPronoun = (text, name, gender) => {
  if (!PRONOUNS[gender]) return null;
  const others = new Set(Object.entries(PRONOUNS).flatMap(([g, ps]) => (g === gender ? [] : ps)));
  return words(text, name).find((w) => others.has(w)) ?? null;
};

/** The first two words, with the card's name as one word. */
const opening = (text, name) => (text.split(name).join(" {name} ").toLowerCase().match(/\{name\}|[a-z0-9']+/g) ?? []).slice(0, 2).join(" ");

/**
 * Problems with the cards' bios: each must be BIO_FIT.min_chars..max_chars long, drawn at its
 * slot's full size and filling min_fill..max_fill of the slot's height (from the recorded layout),
 * and no two may share BIO_FIT.shared_words words in a row, their first two words, or a simile (a 3-word
 * run around "like" or "as", or "like" comparing to the same word). None may open with a word in
 * BIO_FIT.banned_openings, hold more than max_similes "like", use a banned_words word, a banned_marks mark or another gender's
 * pronouns, or end on a sentence shorter than last_sentence_words words; at most
 * name_openings open with the card's name. `bios` is [{ where, name, text, gender?, layout?, slot? }].
 */
export function checkBios(bios, fit = BIO_FIT) {
  const problems = [];
  const pct = (x) => `${Math.round(x * 100)}%`;
  for (const b of bios) {
    const first = opening(b.text, b.name).split(" ")[0];
    if ((fit.banned_openings ?? []).includes(first)) problems.push(`${b.where}: bio opens with "${first}"`);
    const mark = (fit.banned_marks ?? []).find((m) => b.text.includes(m));
    if (mark) problems.push(`${b.where}: bio uses "${mark}"`);
    const banned = (fit.banned_words ?? []).map(stem);
    const stock = words(b.text, b.name).find((w) => banned.some((x) => w.startsWith(x)));
    const named = b.text.split(b.name).length - 1;
    if (named !== 1) problems.push(`${b.where}: bio names the card ${named} times, not once`);
    if ((b.text.match(/"/g) ?? []).length % 2 || (b.text.match(/\u201c/g) ?? []).length !== (b.text.match(/\u201d/g) ?? []).length)
      problems.push(`${b.where}: bio leaves a quotation open`);
    if (stock) problems.push(`${b.where}: bio uses the stock word "${stock}"`);
    const last = b.text.trim().split(/(?<=[.!?])\s+/).pop() ?? "";
    if (fit.last_sentence_words !== undefined && words(last, b.name).length < fit.last_sentence_words)
      problems.push(`${b.where}: bio ends on a fragment ("${last}")`);
    const pronoun = wrongPronoun(b.text, b.name, b.gender);
    if (pronoun) problems.push(`${b.where}: bio says "${pronoun}" of a ${b.gender} character`);
    const likes = words(b.text, b.name).filter((w) => w === "like").length;
    if (fit.max_similes !== undefined && likes > fit.max_similes) problems.push(`${b.where}: bio has ${likes} "like" similes, over ${fit.max_similes}`);
    if (b.text.length < fit.min_chars || b.text.length > fit.max_chars)
      problems.push(`${b.where}: bio is ${b.text.length} characters, outside ${fit.min_chars}-${fit.max_chars}`);
    if (b.layout && b.slot) {
      const { size, ascent, descent, lines } = b.layout;
      const lineH = Math.round((ascent + descent) * b.slot.line_spacing);
      const fill = (lineH * (lines.length - 1) + ascent + descent) / b.slot.height;
      if (size < b.slot.size) problems.push(`${b.where}: bio shrinks to ${size} px (the box draws it at ${b.slot.size})`);
      else if (fill < fit.min_fill || fill > fit.max_fill)
        problems.push(`${b.where}: bio fills ${pct(fill)} of its box (${lines.length} lines), outside ${pct(fit.min_fill)}-${pct(fit.max_fill)}`);
    }
  }
  const byName = bios.filter((b) => opening(b.text, b.name).startsWith("{name}"));
  if (fit.name_openings !== undefined && byName.length > fit.name_openings)
    problems.push(`${byName.map((b) => b.where).join(", ")}: ${byName.length} bios open with the card's name, over ${fit.name_openings}`);
  for (let i = 0; i < bios.length; i++)
    for (let j = i + 1; j < bios.length; j++) {
      const run = sharedRun(bios[i].text, bios[i].name, bios[j].text, bios[j].name, fit.shared_words);
      if (run) problems.push(`${bios[i].where} and ${bios[j].where}: bios share "${run}"`);
      const simile = sharedSimile(bios[i].text, bios[i].name, bios[j].text, bios[j].name);
      if (simile) problems.push(`${bios[i].where} and ${bios[j].where}: bios share the simile "${simile}"`);
      const heads = simileHeads(bios[i].text, bios[i].name);
      const head = [...simileHeads(bios[j].text, bios[j].name)].find((h) => heads.has(h));
      if (head) problems.push(`${bios[i].where} and ${bios[j].where}: bios both compare "like ${head}…"`);
      if (opening(bios[i].text, bios[i].name) === opening(bios[j].text, bios[j].name))
        problems.push(`${bios[i].where} and ${bios[j].where}: bios open alike ("${opening(bios[i].text, bios[i].name)}")`);
    }
  return problems;
}

// A recording writes no links: one that points up the tree would recurse for good, and one that points out of the fixture
// would publish what it names. So a link stops the tape rather than being followed or skipped.
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) throw new Error(`${p}: a symbolic link in the fixture; record the file itself`);
    return st.isDirectory() ? walk(p) : [p];
  });

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const FRAME_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*(?:\/[A-Za-z0-9][A-Za-z0-9_-]*)?$/;
const FRAME_VERSION = /^[1-9][0-9]*$/;

function safeSegment(value, label) {
  if (typeof value !== "string" || !SAFE_SEGMENT.test(value)) {
    throw new Error(`${label} ${JSON.stringify(value)} is not a single safe path segment`);
  }
  return value;
}

function insideFixture(fixtureDir, file, label) {
  const root = resolve(fixtureDir);
  const rel = relative(root, file);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`${label} escapes the fixture`);
  }
  return file;
}

const sameOrInside = (child, parent) => {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

/** `GET /projects` and each project's `GET /projects/{id}`, when the fixture was recorded with them (wire 1.11 on). */
export function projectsOf(fixtureDir) {
  if (!existsSync(join(fixtureDir, "projects.json"))) return { projects: { projects: [] }, project_details: [], project_layers: {} };
  const read = (rel) => JSON.parse(readFileSync(join(fixtureDir, rel), "utf8"));
  const projects = read("projects.json");
  const details = projects.projects.map((p) => {
    safeSegment(p.id, "project id");
    insideFixture(fixtureDir, resolve(fixtureDir, "projects", `${p.id}.json`), `project id ${p.id}`);
    return read(`projects/${p.id}.json`);
  });
  // Backgrounds, tracker and training views (wire 1.12 on), read as the mock reads them.
  return { projects, project_details: details, project_layers: readLayers(fixtureDir) };
}

/** `--out` is removed before it is rewritten. Refuse the repo, the fixture, any directory containing either, or anything inside the fixture. */
export function refuseOutput(outDir, fixtureDir, root) {
  const outR = resolve(outDir);
  const rootR = resolve(root);
  const fixR = resolve(fixtureDir);
  if (sameOrInside(rootR, outR) || sameOrInside(fixR, outR) || sameOrInside(outR, fixR)) {
    throw new Error(`refusing to wipe ${outR}: it is the repo, inside the fixture, or a directory that contains either`);
  }
}

/**
 * Where a frame's files sit in the fixture and the tape: `frames/<id>/<version>`. A project's own frame
 * (`<project>/<name>`, wire 1.16) takes nested directories, as record_demo.py writes them; lib/tape.ts frameTapeDir
 * builds the same path in the page, and scripts/mock_mint.mjs reads it there.
 */
export const frameDir = (id, version) => {
  if (typeof id !== "string" || !FRAME_ID.test(id)) {
    throw new Error(`frame id ${JSON.stringify(id)} is not a safe path segment`);
  }
  const v = String(version);
  if (!FRAME_VERSION.test(v)) {
    throw new Error(`frame version ${JSON.stringify(version)} is not a safe path segment`);
  }
  return `frames/${id}/${v}`;
};

/** The images and fonts the tape copies beside tape.json. */
const COPIED = /\.(png|jpe?g|ttf|otf|woff2?)$/i;

/** The tape for `fixtureDir`, and the image and font paths to copy beside it. Throws on anything not public. */
export function buildTape(fixtureDir, { kind, note } = {}) {
  if (!existsSync(join(fixtureDir, "health.json"))) throw new Error(`no fixture at ${fixtureDir}`);
  const read = (rel) => JSON.parse(readFileSync(join(fixtureDir, rel), "utf8"));
  const recorded = existsSync(join(fixtureDir, "provenance.json")) ? read("provenance.json") : {};
  kind ??= recorded.kind ?? "sample";
  note ??= recorded.note ?? DEFAULT_NOTE;
  if (!["sample", "recorded"].includes(kind)) throw new Error(`--kind must be sample or recorded, not ${kind}`);
  const problems = [];
  for (const file of walk(fixtureDir).filter((f) => /\.(json|md)$/.test(f))) {
    const text = readFileSync(file, "utf8");
    problems.push(...checkPublic(text, relative(fixtureDir, file)));
    if (file.endsWith(".json")) problems.push(...checkSpoilers(JSON.parse(text), relative(fixtureDir, file)));
  }
  // The bytes checked here are the bytes written later (pack-argus-assay-2880ce53f0). A file that changes
  // on disk between the check and the copy is not what gets published.
  const copies = new Map();
  for (const file of walk(fixtureDir).filter((f) => COPIED.test(f))) {
    const rel = relative(fixtureDir, file).split("\\").join("/");
    const buf = readFileSync(file);
    copies.set(rel, buf);
    problems.push(...checkBinary(buf, rel));
  }
  if (problems.length) throw new Error(`refusing to make a public tape, ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);

  const health = read("health.json");
  const drafts = read("drafts.json").items.map((item) => {
    safeSegment(item?.id, "draft id");
    insideFixture(fixtureDir, resolve(fixtureDir, "drafts", `${item.id}.json`), `draft id ${item.id}`);
    return read(`drafts/${item.id}.json`);
  }).reverse(); // the list is newest first
  const layouts = {};
  for (const d of drafts) {
    safeSegment(d?.id, "draft id");
    const layoutPath = insideFixture(fixtureDir, resolve(fixtureDir, "drafts", d.id, "layout.json"), `draft id ${d.id}`);
    if (existsSync(layoutPath)) layouts[d.id] = read(`drafts/${d.id}/layout.json`);
  }
  const samples = read("samples.json").items.map((job) => {
    safeSegment(job?.id, "sample id");
    insideFixture(fixtureDir, resolve(fixtureDir, "samples", `${job.id}.json`), `sample id ${job.id}`);
    return read(`samples/${job.id}.json`);
  }).reverse();
  const frames = read("frames.json");
  // Every frame's overlay is on the tape where the page will ask for it (a project's frame in nested directories).
  const missing = frames.filter((f) => {
    const rel = frameDir(f?.frame?.id, f?.frame?.version);
    const overlay = insideFixture(fixtureDir, resolve(fixtureDir, rel, "overlay.png"), `frame ${f.frame.id} v${f.frame.version}`);
    return !existsSync(overlay);
  });
  if (missing.length) throw new Error(`no overlay for frame(s) ${missing.map((f) => `${f.frame.id} v${f.frame.version}`).join(", ")} (want frames/<id>/<version>/overlay.png)`);
  const slotOf = (ref) => frames.find((f) => f.frame.id === ref?.id && f.frame.version === ref?.version)?.frame.texts[BIO_FIT.slot];
  const bios = [
    ...drafts.filter((d) => d.draft.bio).map((d) => ({
      where: `draft ${d.id} (${d.draft.name})`, name: d.draft.name, text: d.draft.bio.text, gender: d.draft.request?.variables?.gender,
      layout: layouts[d.id]?.slots?.[BIO_FIT.slot], slot: slotOf(d.draft.frame),
    })),
    ...samples.flatMap((job) => job.items.filter((it) => it.bio).map((it) => ({ where: `sample ${job.id}/${it.n}`, name: job.request.name, text: it.bio, gender: it.variables?.gender }))),
  ];
  const bioProblems = checkBios(bios);
  if (bioProblems.length) throw new Error(`refusing to make the tape, ${bioProblems.length} bio problem(s) (scripts/bio_fit.json)\n  ${bioProblems.join("\n  ")}`);
  const files = [...copies.keys()].sort();
  const tape = {
    format: "argus-assay-tape",
    version: 1,
    recorded_at: drafts.map((d) => d.draft.created_at).sort().at(-1),
    provenance: { kind, source: recorded.source ?? "argus-mint scripts/api_fixture.py", mint_version: health.version ?? null, note },
    health,
    templates: read("templates.json"),
    frames,
    bios: read("bios.json"),
    library: existsSync(join(fixtureDir, "library.json")) ? read("library.json") : null,
    drafts,
    layouts,
    samples,
    ...projectsOf(fixtureDir),
    files,
  };
  // The last gate: the tape as written, which also holds what came from no fixture file (a --note flag).
  const last = [...checkPublic(JSON.stringify(tape), "tape"), ...checkSpoilers(tape, "tape")];
  if (last.length) throw new Error(`refusing to make a public tape, ${last.length} problem(s)\n  ${last.join("\n  ")}`);
  Object.defineProperty(tape, "copies", { value: copies, enumerable: false, writable: true, configurable: true });
  return tape;
}

function main() {
  let tape;
  try {
    tape = buildTape(fixture, { kind, note });
  } catch (e) {
    console.error(`make_tape: ${e.message}`);
    process.exit(1);
  }
  refuseOutput(out, fixture, ROOT);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const copies = tape.copies;
  if (!(copies instanceof Map)) throw new Error("internal error: the tape has no checked copies");
  for (const [rel, buf] of copies) {
    if (rel.split("/").some((part) => part === "" || part === "." || part === "..")) throw new Error(`refusing to copy ${rel}`);
    const dest = join(out, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
  }
  const published = { ...tape };
  delete published.copies;
  writeFileSync(join(out, "tape.json"), JSON.stringify(published) + "\n");
  console.log(`make_tape: ${tape.provenance.kind} tape in ${relative(ROOT, out)}/ (${tape.drafts.length} drafts, ${tape.samples.length} sample job(s), ${tape.files.length} files)`);
}

// pack-argus-assay-1d05bb8779: compare paths, not a hand-built URL, which misses a checkout path with a space in it.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) main();
