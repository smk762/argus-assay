/** scripts/check-static.mjs, the static demo's post-build check, run on a small export made here. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../../scripts/check-static.mjs", import.meta.url));
const DOCS = ["", "drafts", "catalogue", "customise", "api", "cli"];

let out = "";
afterEach(() => {
  if (out) rmSync(out, { recursive: true, force: true });
  out = "";
});

/** A page that passes every other check, with `body` in it. */
const page = (body: string) =>
  `<html lang="en" data-dh-label="browser"><head><meta http-equiv="Content-Security-Policy" content="x"></head>` +
  `<body><span>· runs in your browser</span><h1>Page</h1>${body}</body></html>`;

/** An export with a home page and the docs pages, `docsBody` on /docs/api; the script's exit code and output. */
function check(docsBody: string) {
  if (out) rmSync(out, { recursive: true, force: true });
  out = mkdtempSync(join(tmpdir(), "assay-check-static-"));
  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(out, rel)), { recursive: true });
    writeFileSync(join(out, rel), text);
  };
  write("index.html", page(""));
  write("_headers", "");
  write("data-tape/tape.json", JSON.stringify({ files: [], drafts: [], samples: [], templates: [], frames: [], bios: [] }));
  for (const slug of DOCS) write(join("docs", slug, "index.html"), page(slug === "api" ? docsBody : ""));
  const run = spawnSync(process.execPath, [SCRIPT, out], { encoding: "utf8", env: { ...process.env, NEXT_PUBLIC_ASSAY_TAPE_URL: "" } });
  return { status: run.status, text: `${run.stdout}${run.stderr}`, dir: out };
}

describe("check-static", () => {
  it("lets the docs name argus-mint's default address in their prose", () => {
    expect(check("<p>Run <code>argus-mint serve --port 8108</code> on localhost.</p>").status).toBe(0);
  });

  // pack-argus-assay-190a498e9d: the docs' exemption is for that prose, not for the live build's /mint proxy.
  it("refuses the live build's /mint proxy on a docs page too", () => {
    const r = check('<a href="/mint/drafts">drafts</a>');
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/docs[/\\]api[/\\]index\.html references a live argus-mint/);
  });

  it("refuses the /mint proxy however its path is quoted", () => {
    for (const html of [
      "<a href='/mint/drafts'>d</a>",
      "<a href=/mint/drafts>d</a>",
      "<script>fetch(`/mint/drafts`)</script>",
      '<div style="background:url(/mint/a.png)"></div>',
      '<img srcset="/a.png 1x, /mint/b.png 2x">',
      '<div data-x="{&quot;/mint/drafts&quot;}"></div>',
      "<script>fetch('\\/mint\\/drafts')</script>",
      "<script>fetch('\\u002fmint\\u002fdrafts')</script>",
      "<a href='&#47;mint&#47;drafts'>d</a>",
    ])
      expect(check(html).status, html).toBe(1);
    expect(check("<p>The argus-mint docs at docs/mint/ are imported.</p>").status).toBe(0);
  });

  it("counts an h1 in a script or a comment as not on the page", () => {
    expect(check("<script>const t = '<h1>';</script><!-- <h1> old -->").status).toBe(0);
    const extra = check("<h1>Second</h1>");
    expect(extra.status).toBe(1);
    expect(extra.text).toMatch(/has 2 <h1>/);
  });

  it("removes the previous export before writing the next one", () => {
    const first = check("").dir;
    const second = check("").dir;
    expect(existsSync(first)).toBe(false);
    expect(second).not.toBe(first);
    expect(existsSync(second)).toBe(true);
  });
});
