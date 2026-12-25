// Test-only, for the Bombadil job (.github/workflows/ci.yml): never run this on a build that is deployed.
//
// Bombadil instruments every script it serves to the browser for coverage, inline ones included, so
// their bytes no longer match the sha256 hashes scripts/csp.mjs put in each page's CSP <meta>.
// Chrome then refuses Next's inline bootstrap, the page never hydrates, and Bombadil explores the
// loading render: every property passes on a page that shows nothing.
//
// This swaps the script hashes for 'unsafe-inline' in the copy of out/ that Bombadil is pointed at,
// and nothing else: connect-src, img-src, Trusted Types and the rest stay as shipped, so a request
// to another origin or an innerHTML sink still shows up as a console error. The shipped policy is
// checked on the untouched build by scripts/check-static.mjs (CI `pages`) and csp.test.ts.
//
// argus-ci's bombadil.yml has no input for Bombadil's `--instrument-javascript`; with one set to
// `files`, the hashes would hold and this file could go.
//
//   node bombadil/relax-csp.mjs [outDir]   (after `make pages`)
import { readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const META = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"\/>/;
const HASH = /\s'sha256-[A-Za-z0-9+/=]+'/g;

/** @param {string} html @returns {string} html whose CSP <meta> allows inline scripts in place of the hashed ones. */
export function relaxed(html) {
  const meta = META.exec(html);
  if (!meta) throw new Error("no CSP <meta> (run this after scripts/csp.mjs)");
  const directives = meta[1].split("; ");
  const at = directives.findIndex((d) => d.startsWith("script-src "));
  if (at < 0 || !HASH.test(directives[at])) throw new Error("no hashed script-src to relax");
  directives[at] = `${directives[at].replace(HASH, "")} 'unsafe-inline'`;
  return html.replace(meta[0], `<meta http-equiv="Content-Security-Policy" content="${directives.join("; ")}"/>`);
}

// Only when run as a script (scripts/csp.mjs has the same guard): an import, a test's say, must never rewrite an out/.
const isMain = () => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isMain()) {
  const out = process.argv[2] ?? "out";
  const files = readdirSync(out, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".html"))
    .map((e) => join(e.parentPath, e.name));
  if (files.length === 0) throw new Error(`relax-csp: no pages in ${out}`);
  for (const file of files) {
    try {
      writeFileSync(file, relaxed(readFileSync(file, "utf8")));
    } catch (e) {
      throw new Error(`relax-csp: ${file}: ${e instanceof Error ? e.message : e}`);
    }
  }
  console.log(`relax-csp: ${files.length} page(s), for Bombadil only`);
}
