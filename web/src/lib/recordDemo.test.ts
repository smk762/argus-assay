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

  // pack-argus-assay-0559231ec1: reading project files uses UTF-8 and catches OSError/UnicodeDecodeError with the file path.
  it("reads project files as UTF-8 under C locale and reports missing or unreadable files with the path", () => {
    const script = fileURLToPath(new URL("../../../scripts/record_demo.py", import.meta.url));
    const dir = mkdtempSync(join(tmpdir(), "assay-record-utf8-"));
    try {
      const runner = [
        "import ast, json, shutil, sys, types",
        "from pathlib import Path",
        "try:",
        "    import yaml",
        "except ImportError:",
        "    yaml = types.SimpleNamespace(",
        "        YAMLError=ValueError,",
        "        safe_load=lambda s: {'id': 'p', 'version': 1, 'caption': s} if s.strip() else None,",
        "    )",
        "src_text = Path(sys.argv[1]).read_text(encoding='utf-8')",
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
        "    print('OK')",
        "except SystemExit as e:",
        "    print('SYSTEM_EXIT:' + str(e))",
      ].join("\n");
      const cLocaleEnv = { ...process.env, LC_ALL: "C", LANG: "C", PYTHONUTF8: "0", PYTHONCOERCECLOCALE: "0" };

      // Missing project.yaml exits cleanly with the file path instead of uncaught FileNotFoundError.
      const missingDir = join(dir, "missing");
      mkdirSync(missingDir, { recursive: true });
      const missingRun = spawnSync("python3", ["-c", runner, script, missingDir, join(dir, "missing-out")], {
        encoding: "utf8",
        env: cLocaleEnv,
      });
      expect(missingRun.status, missingRun.stderr).toBe(0);
      expect(missingRun.stdout).toContain("SYSTEM_EXIT:");
      expect(missingRun.stdout).toContain(join(missingDir, "project.yaml"));

      // Invalid UTF-8 bytes exit cleanly with the file path instead of uncaught UnicodeDecodeError.
      const badUtf8Dir = join(dir, "bad-utf8");
      mkdirSync(badUtf8Dir, { recursive: true });
      writeFileSync(join(badUtf8Dir, "project.yaml"), Buffer.from([0xff, 0xfe, 0x00]));
      const badUtf8Run = spawnSync("python3", ["-c", runner, script, badUtf8Dir, join(dir, "bad-utf8-out")], {
        encoding: "utf8",
        env: cLocaleEnv,
      });
      expect(badUtf8Run.status, badUtf8Run.stderr).toBe(0);
      expect(badUtf8Run.stdout).toContain("SYSTEM_EXIT:");
      expect(badUtf8Run.stdout).toContain(join(badUtf8Dir, "project.yaml"));

      // Valid non-ASCII UTF-8 project file loads cleanly even under the C locale.
      const utf8Dir = join(dir, "utf8");
      mkdirSync(utf8Dir, { recursive: true });
      writeFileSync(join(utf8Dir, "project.yaml"), 'id: p\nversion: 1\ncaption: "café — lantern"\n', "utf8");
      const utf8Run = spawnSync("python3", ["-c", runner, script, utf8Dir, join(dir, "utf8-out")], {
        encoding: "utf8",
        env: cLocaleEnv,
      });
      expect(utf8Run.status, utf8Run.stderr).toBe(0);
      expect(utf8Run.stdout.trim()).toBe("OK");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("record_demo.py robustness", () => {
  const script = fileURLToPath(new URL("../../../scripts/record_demo.py", import.meta.url));
  const extract = (wanted: string) =>
    [
      "import ast, hashlib, json, os, sys",
      "from datetime import UTC, datetime, timedelta",
      "from pathlib import Path",
      "tree = ast.parse(Path(sys.argv[1]).read_text())",
      `wanted = {${wanted}}`,
      "nodes = [n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.ClassDef, ast.Assign, ast.AnnAssign)) and (getattr(n, 'name', None) in wanted or (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in wanted for t in n.targets)) or (isinstance(n, ast.AnnAssign) and isinstance(n.target, ast.Name) and n.target.id in wanted))]",
      "ns = {'Path': Path, 'json': json, 'hashlib': hashlib, 'os': os, 'sys': sys, 'datetime': datetime, 'UTC': UTC, 'timedelta': timedelta}",
      "exec(compile(ast.Module(body=nodes, type_ignores=[]), sys.argv[1], 'exec'), ns)",
    ].join("\n");

  it("skips a malformed project file and still loads the rest", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-record-badjson-"));
    try {
      mkdirSync(join(dir, "projects"), { recursive: true });
      writeFileSync(join(dir, "provenance.json"), JSON.stringify({ kind: "recorded" }));
      writeFileSync(join(dir, "projects", "bad.json"), "{");
      const sha = "c".repeat(64);
      writeFileSync(
        join(dir, "projects", "good.json"),
        JSON.stringify({ files: [{ doc: { guard: [{ policy: "default", sha256: sha, passed: true, detail: "" }] } }] }),
      );
      const runner = `${extract("'recorded_verdicts'")}\nprint(json.dumps(sorted(ns['recorded_verdicts'](Path(sys.argv[2])))))`;
      const run = spawnSync("python3", ["-c", runner, script, dir], { encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      expect(JSON.parse(run.stdout)).toEqual([`default:${sha}`]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // pack-argus-assay-3278f0e292: non-object or unreadable provenance.json is treated as not recorded, not a crash.
  it("treats non-object or unreadable provenance.json as not recorded", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-record-prov-"));
    try {
      mkdirSync(join(dir, "projects"), { recursive: true });
      const sha = "d".repeat(64);
      writeFileSync(
        join(dir, "projects", "good.json"),
        JSON.stringify({ files: [{ doc: { guard: [{ policy: "default", sha256: sha, passed: true, detail: "" }] } }] }),
      );
      const runner = `${extract("'recorded_verdicts'")}\nprint(json.dumps(ns['recorded_verdicts'](Path(sys.argv[2]))))`;
      for (const raw of ["[]", '"recorded"', "null"]) {
        writeFileSync(join(dir, "provenance.json"), raw);
        const run = spawnSync("python3", ["-c", runner, script, dir], { encoding: "utf8" });
        expect(run.status, `${raw}: ${run.stderr}`).toBe(0);
        expect(JSON.parse(run.stdout), raw).toEqual({});
      }
      writeFileSync(join(dir, "provenance.json"), JSON.stringify({ kind: "recorded" }));
      const unreadableRunner = [
        extract("'recorded_verdicts'"),
        "import stat",
        "prov = Path(sys.argv[2]) / 'provenance.json'",
        "os.chmod(prov, 0)",
        "try:",
        "    print(json.dumps(ns['recorded_verdicts'](Path(sys.argv[2]))))",
        "finally:",
        "    os.chmod(prov, stat.S_IRUSR | stat.S_IWUSR)",
      ].join("\n");
      const unreadableRun = spawnSync("python3", ["-c", unreadableRunner, script, dir], { encoding: "utf8" });
      expect(unreadableRun.status, unreadableRun.stderr).toBe(0);
      expect(JSON.parse(unreadableRun.stdout)).toEqual({});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("falls back to recorded verdicts when the cache file cannot be read", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-record-oserror-"));
    try {
      const cache = join(dir, "verdicts.json");
      writeFileSync(cache, "{}\n");
      const runner = [
        extract("'CachedDarkroom'"),
        "import os, stat",
        "path = Path(sys.argv[2])",
        "os.chmod(path, 0)",
        "try:",
        "    cd = ns['CachedDarkroom'](None, path, {'default:abc': [True, '']})",
        "    print(json.dumps(cd.kept))",
        "finally:",
        "    os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)",
      ].join("\n");
      const run = spawnSync("python3", ["-c", runner, script, cache], { encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      expect(JSON.parse(run.stdout)).toEqual({ "default:abc": [true, ""] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("raises AttributeError, not RecursionError, when CachedDarkroom has no inner", () => {
    const runner = [
      extract("'CachedDarkroom'"),
      "cd = ns['CachedDarkroom'].__new__(ns['CachedDarkroom'])",
      "try:",
      "    cd.generate",
      "    raise SystemExit('expected AttributeError')",
      "except AttributeError:",
      "    print('ok')",
      "except RecursionError:",
      "    raise SystemExit('recurred')",
    ].join("\n");
    const run = spawnSync("python3", ["-c", runner, script], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout.trim()).toBe("ok");
  });

  it("lists a cached safety rejection for purge, and names each refused ref as it happens", () => {
    expect(py).toMatch(/safety_rejected[\s\S]{0,200}refused\.append\(meta\["ref"\]\)/);
    expect(py).toMatch(/darkroom refused \{r\.ref\}; purge it/);
    expect(py).toMatch(/darkroom refused \{meta\['ref'\]\}; purge it/);
  });

  it("resolves --until across UTC midnight to an absolute deadline", () => {
    const runner = [
      extract("'resolve_until'"),
      "now = datetime(2026, 12, 29, 23, 0, tzinfo=UTC)",
      "deadline = ns['resolve_until']('02:00', now)",
      "print(deadline.isoformat())",
      "late = datetime(2026, 12, 30, 0, 5, tzinfo=UTC)",
      "assert late < deadline",
      "assert datetime(2026, 12, 30, 2, 0, tzinfo=UTC) >= deadline",
    ].join("\n");
    const run = spawnSync("python3", ["-c", runner, script], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout.trim()).toBe("2026-12-30T02:00:00+00:00");
  });

  it("does not import sample-fixture bio verdicts from a recorded directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-record-samples-"));
    try {
      mkdirSync(join(dir, "samples"), { recursive: true });
      writeFileSync(join(dir, "provenance.json"), JSON.stringify({ kind: "recorded" }));
      writeFileSync(
        join(dir, "samples", "job.json"),
        JSON.stringify({ items: [{ bio_attempts: [{ outcome: "ok", text: "stand-in bio" }] }] }),
      );
      const runner = `${extract("'recorded_verdicts'")}\nprint(json.dumps(ns['recorded_verdicts'](Path(sys.argv[2]))))`;
      const run = spawnSync("python3", ["-c", runner, script, dir], { encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      expect(JSON.parse(run.stdout)).toEqual({});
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
