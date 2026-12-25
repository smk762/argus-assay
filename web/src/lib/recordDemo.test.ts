/**
 * scripts/record_demo.py and the recording doc, read as source.
 * The demo recorder: error responses, a second authoring, and a superseded moderator note.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const py = readFileSync(new URL("../../../scripts/record_demo.py", import.meta.url), "utf8");
const doc = readFileSync(new URL("../../../docs/demo-recording.md", import.meta.url), "utf8");

describe("record_demo.py", () => {
  // pack-argus-assay-7f242c0a22
  it("refuses an error response before writing it into the fixture", () => {
    expect(py).toMatch(/if response\.status_code != 200:\n\s+sys\.exit\(f"recording \{path\}: HTTP \{response\.status_code\}/);
  });

  // pack-argus-assay-078f1c83d4
  it("copies project frames again when the destination is already there", () => {
    expect(py).toMatch(/copytree\([\s\S]*?dirs_exist_ok=True\)/);
  });

  // pack-argus-assay-b1ba926e7b
  it("keeps a moderator note when the card's art changes", () => {
    expect(py).not.toMatch(/txt\.unlink/);
    expect(py).toMatch(/txt\.name \+ "\.bak"/);
    expect(doc).not.toMatch(/deletes that note/);
    expect(doc).toMatch(/\.txt\.bak/);
  });

  it("stops when the portrait library has no entries", () => {
    expect(py).toMatch(/has no entries, so there is no default model/);
  });

  it("approves the version that was saved and stops when that approval is refused", () => {
    expect(py).toMatch(/saved_version/);
    expect(py).not.toMatch(/\{item\}\/1\/review/);
    expect(py).toMatch(/if r\.status_code >= 300:\n\s+sys\.exit\(f"approve/);
  });

  it("leaves the sample poll when the response is not 200", () => {
    expect(py).toMatch(/if response\.status_code != 200:\n\s+sys\.exit\(f"recording \/samples\/\{job_id\}/);
  });

  it("puts the teaser seed back after the teasers are made", () => {
    expect(py).toMatch(/finally:\n\s+teasers_mod\.teaser_seed = derived/);
  });

  it("seeds cached text verdicts only from a real recorded fixture, never a stand-in sample or unchecked", () => {
    const script = fileURLToPath(new URL("../../../scripts/record_demo.py", import.meta.url));
    const dir = mkdtempSync(join(tmpdir(), "assay-record-verdicts-"));
    try {
      const sha = "a".repeat(64);
      const uncheckedSha = "b".repeat(64);
      for (const kind of ["sample", "recorded"]) {
        const fix = join(dir, kind);
        mkdirSync(join(fix, "projects"), { recursive: true });
        writeFileSync(join(fix, "provenance.json"), JSON.stringify({ kind }));
        writeFileSync(
          join(fix, "projects", "example-teasers.json"),
          JSON.stringify({
            files: [
              {
                doc: {
                  guard: [
                    { policy: "default", sha256: sha, passed: true, detail: "" },
                    { policy: "default", sha256: uncheckedSha, passed: false, detail: "unchecked" },
                  ],
                },
              },
            ],
          }),
        );
      }
      const cacheFile = join(dir, "cache", "verdicts.json");
      const runner = [
        "import ast, hashlib, json, os, sys",
        "from pathlib import Path",
        "tree = ast.parse(Path(sys.argv[1]).read_text())",
        "wanted = {'recorded_verdicts', 'CachedDarkroom'}",
        "nodes = [n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.ClassDef)) and n.name in wanted]",
        "ns = {'Path': Path, 'json': json, 'hashlib': hashlib, 'os': os, 'sys': sys}",
        "exec(compile(ast.Module(body=nodes, type_ignores=[]), sys.argv[1], 'exec'), ns)",
        "sample = ns['recorded_verdicts'](Path(sys.argv[2]) / 'sample')",
        "real = ns['recorded_verdicts'](Path(sys.argv[2]) / 'recorded')",
        "cache_path = Path(sys.argv[3])",
        "cd = ns['CachedDarkroom'](None, cache_path, real)",
        "persisted = json.loads(cache_path.read_text())",
        "print(json.dumps({'sample': len(sample), 'real': len(real), 'persisted': len(persisted), 'miss': list(cd.check_text('new text'))}))",
      ].join("\n");
      const run = spawnSync("python3", ["-c", runner, script, dir, cacheFile], { encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      expect(JSON.parse(run.stdout)).toEqual({ sample: 0, real: 1, persisted: 1, miss: [false, "unchecked"] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // pack-argus-assay-7a35b298eb: empty or non-mapping YAML/JSON files exit with a clear error naming the file.
  it("reports the file path instead of crashing on empty or non-mapping project files", () => {
    const script = fileURLToPath(new URL("../../../scripts/record_demo.py", import.meta.url));
    const dir = mkdtempSync(join(tmpdir(), "assay-record-doc-"));
    try {
      const cases = [
        { name: "empty-yaml", rel: "project.yaml", content: "" },
        { name: "empty-json", rel: "teasers/empty.json", content: "", setup: { "project.yaml": "id: p\nversion: 1\n" } },
        { name: "list-json", rel: "identities/list.json", content: "[]", setup: { "project.yaml": "id: p\nversion: 1\n" } },
      ];
      for (const c of cases) {
        const src = join(dir, c.name);
        mkdirSync(src, { recursive: true });
        for (const [k, v] of Object.entries(c.setup ?? {})) {
          mkdirSync(join(src, k, ".."), { recursive: true });
          writeFileSync(join(src, k), v);
        }
        const target = join(src, c.rel);
        mkdirSync(join(target, ".."), { recursive: true });
        writeFileSync(target, c.content);

        const runner = [
          "import ast, json, shutil, sys, types",
          "from pathlib import Path",
          "try:",
          "    import yaml",
          "except ImportError:",
          "    yaml = types.SimpleNamespace(",
          "        YAMLError=ValueError,",
          "        safe_load=lambda s: None if not s.strip() else {'id': 'p', 'version': 1},",
          "    )",
          "src_text = Path(sys.argv[1]).read_text()",
          "tree = ast.parse(src_text)",
          "wanted = {'load_project_doc', 'author_project'}",
          "nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in wanted]",
          "mod = ast.Module(body=nodes, type_ignores=[])",
          "class Resp:",
          "    status_code = 200",
          "    text = ''",
          "class Client:",
          "    def post(self, *a, **kw): return Resp()",
          "ns = {",
          "    'Path': Path, 'json': json, 'yaml': yaml, 'shutil': shutil, 'sys': sys,",
          "    'PROJECT': 'example-teasers', 'REVIEW_KEYS': (), 'AUTH': {}, 'PROJECT_APPROVE': (),",
          "    'approved': lambda *a, **kw: None, 'TestClient': object,",
          "}",
          "exec(compile(mod, sys.argv[1], 'exec'), ns)",
          "try:",
          "    ns['author_project'](Client(), Path(sys.argv[2]), 'tester', Path(sys.argv[3]))",
          "    print('NO_EXIT')",
          "except SystemExit as e:",
          "    print('SYSTEM_EXIT:' + str(e))",
        ].join("\n");
        const run = spawnSync("python3", ["-c", runner, script, src, join(dir, `${c.name}-out`)], { encoding: "utf8" });
        expect(run.status, `${c.name}: ${run.stderr}`).toBe(0);
        expect(run.stdout, c.name).toContain("SYSTEM_EXIT:");
        expect(run.stdout, c.name).toContain(target);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the recording doc", () => {
  it("says the published Anvil key must hold no role on the demo contract", () => {
    expect(doc).toMatch(/must hold no role on the contract/);
  });

  it("counts the current recording's 22 renders, and keeps the older text-check total apart from phase 1", () => {
    expect(doc).toMatch(/22 at 1152×896/);
    expect(doc).not.toMatch(/Renders \(6, plus retries\)/);
    expect(doc).not.toMatch(/9 project texts, as in phase 1/);
    expect(doc).toMatch(/22 bios: 33 checks/);
  });
});
