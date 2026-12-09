/**
 * pack-argus-assay-c425648c30: a link into a project carries its id URL-encoded, as the page's own fetches do (lib/api.ts),
 * so a `#`, `?`, `%` or `/` in an id can't cut it short or name another route.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..");
const modules = readdirSync(src, { recursive: true, withFileTypes: true })
  // Every source module, .ts as well as .tsx: a link helper in lib/ is as likely to build one (pack-argus-assay-3a838db037).
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name))
  .map((e) => relative(src, join(e.parentPath, e.name)).split(sep).join("/"));

/**
 * Each link into a project whose id isn't encoded: a template literal (`${ id }`, spaces or not) or a quoted
 * "/projects/" with something other than encodeURIComponent(...) added to it (pack-argus-assay-c96181e887).
 */
function rawProjectLinks(text: string): string[] {
  // `/projects/` anywhere in the string, not only at its start: a base or prefix before it (`${base}/projects/${id}`,
  // "/api/projects/" + id) builds the same link (pack-argus-assay-0600c7c1bc).
  const template = /`[^`]*\/projects\/\$\{(?!\s*encodeURIComponent\()[^}]*\}/g;
  const joined = /(["'`])[^"'`]*\/projects\/\1\s*\+\s*(?!encodeURIComponent\()[^\s;,)]+/g;
  return [...text.matchAll(template), ...text.matchAll(joined)].map((m) => m[0]);
}

describe("links into a project", () => {
  it("finds an unencoded id however the link is built", () => {
    for (const bad of [
      "`/projects/${id}`",
      "`/projects/${ id }/files`",
      '"/projects/" + id',
      "'/projects/' + p.id",
      '"/projects/"+id',
      // A prefix before it, or a template joined with +.
      "`${base}/projects/${id}`",
      "`/api/projects/${id}`",
      '"/api/projects/" + id',
      "`/projects/` + id",
    ])
      expect(rawProjectLinks(`href={${bad}}`), bad).toHaveLength(1);
    for (const good of [
      "`/projects/${encodeURIComponent(id)}`",
      "`/projects/${ encodeURIComponent(id) }`",
      '"/projects/" + encodeURIComponent(id)',
      '"/projects"',
      "`${base}/projects/${encodeURIComponent(id)}`",
      '"/api/projects/" + encodeURIComponent(id)',
    ])
      expect(rawProjectLinks(`href={${good}}`), good).toEqual([]);
  });

  it("encode the project's id", () => {
    for (const file of modules) expect(rawProjectLinks(readFileSync(join(src, file), "utf8")), file).toEqual([]);
  });

  it("encode it once: never a value that is already encoded (pack-argus-assay-a0b248223f)", () => {
    for (const file of modules) {
      const text = readFileSync(join(src, file), "utf8");
      const encoded = [...text.matchAll(/\bconst (\w+) = encodeURIComponent\(/g)].map((m) => m[1]);
      // `name` matched \w+ above, so it carries no regex syntax (and the source read is this repo's own).
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      const twice = encoded.filter((name) => new RegExp(`encodeURIComponent\\(${name}\\)`).test(text));
      expect(twice, file).toEqual([]);
    }
  });
});
