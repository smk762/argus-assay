"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";

import { CatalogueBadge, DocLink, Hash, INPUT, PageLoading, PageTitle, useLoad } from "@/components/bits";
import { useMint } from "@/components/MintProvider";
import { BackgroundsSection } from "@/components/Backgrounds";
import { FileEditor, type Choices } from "@/components/ProjectEditors";
import { TrainingPanel } from "@/components/Training";
import { Button, Card, Kv, Notice, SectionTitle, Spinner } from "@/components/ui";
import { getBackgrounds, getFrames, getProject, getTemplates, ReviewedContentChanged, reviewProjectFile } from "@/lib/api";
import { catalogueHref } from "@/lib/catalogueRoute";
import { staticDemo } from "@/lib/demo";
import {
  currentVerdicts,
  docForDisplay,
  docOf,
  editorChoices,
  fileKey,
  filesOf,
  groupFrames,
  isWithheld,
  PRESENCE_TEXT,
  PROJECT_KINDS,
  PROVENANCE_TEXT,
  projectFile,
  refText,
  refValue,
  spoilerText,
  storedVerdicts,
  teaserOrder,
  verdictCountsNow,
  VERDICT,
  WRITTEN_ELSEWHERE,
  type ProjectKind,
} from "@/lib/projects";
import { readReviewer, saveReviewer } from "@/lib/reviewer";
import { catalogueAction, samplingText } from "@/lib/status";
import { when } from "@/lib/time";
import { onTokenChange } from "@/lib/token";
import type { FrameInfo, ProjectChecks, ProjectDetail, ProjectFile } from "@/lib/types";

/** Why the moderator's controls are off here, or null. */
function useAuthoring(): string | null {
  const { health, hasToken } = useMint();
  if (!health) return "Waiting for argus-mint.";
  if (!health.capabilities.author_catalogue) {
    return staticDemo()
      ? "This demo shows the recorded project; authoring and review need a running argus-mint."
      : "This server can't write project files (no moderator token is set on it, its projects directory isn't writable, or it is read-only).";
  }
  return hasToken ? null : "Set the moderator token (key icon) to author and review.";
}

function Verdict({ passed }: { passed: boolean }) {
  const v = passed ? VERDICT.passed : VERDICT.refused;
  return (
    <span className={passed ? "text-success" : "text-error"}>
      <span aria-hidden="true">{v.mark}</span> {v.label}
    </span>
  );
}

function ChecksPanel({ checks }: { checks: ProjectChecks }) {
  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <SectionTitle>Checks</SectionTitle>
        <DocLink topic="project-checks">What argus-mint checks</DocLink>
      </div>
      {!checks.guard_ran ? (
        <Notice tone="warning" className="mb-2">
          No darkroom is configured on this server, so SingGuard can&apos;t judge text: a file whose texts have no verdict that still holds
          can&apos;t be approved.
        </Notice>
      ) : null}
      <h3 className="mt-1 text-small font-medium text-text-secondary">Problems</h3>
      {checks.problems.length ? (
        <ul className="list-disc space-y-0.5 pl-5 text-small">
          {checks.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : (
        <p className="text-small text-text-muted">argus-mint reports none.</p>
      )}
      <h3 className="mt-3 text-small font-medium text-text-secondary">Spoiler list</h3>
      {checks.spoiler_rules.length ? (
        <ul className="list-disc space-y-0.5 pl-5 text-small">
          {checks.spoiler_rules.map((n) => (
            <li key={n}>{spoilerText(n)}</li>
          ))}
        </ul>
      ) : (
        <p className="text-small text-text-muted">No rule matches. A match is reported by its number only.</p>
      )}
      <p className="mt-3 text-caption text-text-muted">
        SingGuard&apos;s verdicts are shown with each file below. <DocLink topic="project-guard">How verdicts are kept</DocLink>
      </p>
    </Card>
  );
}

/** One file's SingGuard record: each stored verdict, when it was made, and whether argus-mint still counts it. */
function Verdicts({ file, checks }: { file: ProjectFile; checks: ProjectChecks }) {
  const stored = storedVerdicts(file.doc);
  const current = currentVerdicts(checks, file);
  if (!stored.length) return <p className="text-small text-text-muted">No SingGuard verdict is stored in this file.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-small">
        <caption className="sr-only">SingGuard verdicts on {refText(file)}</caption>
        <thead className="text-caption text-text-muted">
          <tr>
            <th scope="col" className="py-1 pr-3 font-medium">Field</th>
            <th scope="col" className="py-1 pr-3 font-medium">Verdict</th>
            <th scope="col" className="py-1 pr-3 font-medium">Policy</th>
            <th scope="col" className="py-1 pr-3 font-medium">Checked</th>
            <th scope="col" className="py-1 font-medium">Counts now</th>
          </tr>
        </thead>
        <tbody>
          {stored.map((v, i) => (
            // A file may hold two verdicts on one text under one policy (a re-check): the position tells them apart.
            <tr key={`${i}:${v.field}:${v.sha256}:${v.policy}`} className="border-t border-base-600/40 align-top">
              <td className="py-1 pr-3 font-mono">{v.field}</td>
              <td className="py-1 pr-3">
                <Verdict passed={v.passed} />
                {v.detail ? <span className="block text-caption text-text-secondary">{v.detail}</span> : null}
              </td>
              <td className="py-1 pr-3">{v.policy}</td>
              <td className="py-1 pr-3">{when(v.checked_at)}</td>
              <td className="py-1">{verdictCountsNow(stored, i, current) ? "Yes" : "No: the text or the policy changed since"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Quote({ children }: { children: ReactNode }) {
  return <blockquote className="whitespace-pre-wrap border-l-2 border-base-600 pl-3 text-small">{children}</blockquote>;
}

function Text({ label, value, empty = "none" }: { label: string; value: string | null | undefined; empty?: string }) {
  return (
    <div className="mt-2">
      <h4 className="text-caption text-text-muted">{label}</h4>
      {value ? <Quote>{value}</Quote> : <p className="text-small text-text-muted">{empty}</p>}
    </div>
  );
}

/** A file's content, laid out for reading. */
function DocBody({ file, detail }: { file: ProjectFile; detail: ProjectDetail }) {
  if (file.kind === "project") {
    const d = docOf(file as ProjectFile & { kind: "project" });
    return (
      <dl>
        <Kv label="Working title">{d.title}</Kv>
        <Kv label="Attribution">{d.attribution ?? "none: quotes are unsigned"}</Kv>
        <Kv label="“Generated image” label">{d.generated_label === false ? "off" : "on"}</Kv>
        <Kv label="Frames">{d.frames?.length ? d.frames.map(refText).join(", ") : "none listed"}</Kv>
        <Kv label="SingGuard policy">{d.policy ?? "default"}</Kv>
        <Kv label="Checkpoint family">{d.family ?? "sdxl"}</Kv>
        <Kv label="Style LoRA">{d.style_lora ? `${d.style_lora.name} @ ${d.style_lora.weight ?? 1}` : "none yet"}</Kv>
      </dl>
    );
  }
  if (file.kind === "identity") {
    const d = docOf(file as ProjectFile & { kind: "identity" });
    return (
      <>
        <dl>
          <Kv label="Voice">{d.voice}</Kv>
          <Kv label="Presence">{PRESENCE_TEXT[d.presence] ?? d.presence}</Kv>
          {d.frame ? <Kv label="Frame">{refText(d.frame)}</Kv> : null}
          <Kv label="LoRA">
            {d.lora ? `${d.lora.name} @ ${d.lora.weight ?? 1}, passed by proof run ${d.proof_run}${d.proof_export ? ` against export ${d.proof_export}` : ""}` : "none yet"}
          </Kv>
          {d.presence === "embodied" ? (
            <Kv label="Checked on">{d.check_metric ? `${d.check_metric}${d.min_score != null ? `, at least ${d.min_score}` : ", no minimum set"}` : "not set"}</Kv>
          ) : null}
          {d.training ? (
            <Kv label="Training">
              {d.training.candidates ?? 60} candidates on {d.training.model} ({d.training.width ?? 1024}×{d.training.height ?? 1024}), {d.training.train ?? 30} to train and{" "}
              {d.training.held_out ?? 8} held out, trigger <code>{d.training.trigger}</code>
            </Kv>
          ) : null}
        </dl>
        {d.presence === "embodied" ? (
          <>
            <Text label="Appearance prompt" value={d.prompt} />
            <Text label="Negative prompt" value={d.negative} />
          </>
        ) : null}
        <h4 className="mt-2 text-caption text-text-muted">References</h4>
        {d.references?.length ? (
          <ul className="text-small">
            {d.references.map((r, i) =>
              isWithheld(r) ? (
                <li key={i}>{PROVENANCE_TEXT.consented} (file, hash and release shown only to the moderator)</li>
              ) : (
                <li key={i}>
                  <code>{r.file}</code> <Hash value={r.sha256} />: {PROVENANCE_TEXT[r.provenance?.kind as keyof typeof PROVENANCE_TEXT] ?? r.provenance?.kind ?? "no provenance"}
                  {r.provenance?.source ? `, from ${r.provenance.source}` : ""}
                  {r.provenance?.license ? `, licence ${r.provenance.license}` : ""}
                  {r.provenance?.release_sha256 ? (
                    <>
                      , release <Hash value={r.provenance.release_sha256} />
                    </>
                  ) : null}
                  {r.provenance?.generator ? `, generated with ${r.provenance.generator.model ?? "a model"}${r.provenance.generator.seed != null ? ` (seed ${r.provenance.generator.seed})` : ""}` : ""}
                  {r.held_out ? ", held out of training" : ""}
                </li>
              ),
            )}
          </ul>
        ) : (
          <p className="text-small text-text-muted">none</p>
        )}
      </>
    );
  }
  if (file.kind === "scene") {
    const d = docOf(file as ProjectFile & { kind: "scene" });
    const a = d.character_area;
    return (
      <>
        <dl>
          <Kv label="Checkpoint">{d.model}</Kv>
          <Kv label="Sampling">{samplingText({ ...d.sampling, clip_skip: d.sampling.clip_skip ?? undefined, guidance: d.sampling.guidance ?? undefined })}</Kv>
          <Kv label="Size">
            {d.width}×{d.height}
          </Kv>
          <Kv label="Backgrounds to review">{d.backgrounds ?? 3}</Kv>
          <Kv label="Where a figure may go">{a ? `${a.width}×${a.height} at (${a.x}, ${a.y})` : "nowhere: nobody is painted in"}</Kv>
          <Kv label="Attempts on a refusal">up to {d.max_attempts ?? 4}</Kv>
        </dl>
        <Text label="Background prompt" value={d.prompt} />
        <Text label="Negative prompt" value={d.negative} />
      </>
    );
  }
  if (file.kind === "line") {
    const d = docOf(file as ProjectFile & { kind: "line" });
    return (
      <>
        <dl>
          <Kv label="Voice">{d.voice}</Kv>
          <Kv label="Source">{d.source}</Kv>
        </dl>
        <Text label="Text, verbatim" value={d.text} />
        <Text label="Published wording" value={d.published} empty="the text as it is" />
      </>
    );
  }
  if (file.kind === "pose") {
    const d = docOf(file as ProjectFile & { kind: "pose" });
    return (
      <>
        <Text label="Description" value={d.description} />
        <dl>
          <Kv label="Source">{d.source}</Kv>
          <Kv label="Source image">{d.source_sha256 ? <Hash value={d.source_sha256} /> : "not recorded"}</Kv>
          <Kv label="Keypoints">
            {d.keypoints?.length ?? 0}, in a {d.width}x{d.height} frame
          </Kv>
          <Kv label="Fitted to the figure's area">{d.fit ?? "skeleton"}</Kv>
          <Kv label="Hands, face">
            {d.hands === false ? "no hands" : "hands"}, {d.face === false ? "no face" : "face"}
          </Kv>
          <Kv label="ControlNet strength">{d.strength ?? 0.8}</Kv>
          <Kv label="ControlNet">{d.controlnet ?? "darkroom's default"}</Kv>
        </dl>
      </>
    );
  }
  const d = docOf(file as ProjectFile & { kind: "teasers" });
  const line = (id: string, version: number) => filesOf(detail, "line").find((f) => f.id === id && f.version === version);
  const order = teaserOrder(d.teasers ?? {});
  if (!order.length) return <p className="text-small text-text-muted">No teasers yet.</p>;
  return (
    <ol className="space-y-3">
      {order.map((n) => {
        const t = d.teasers[n];
        const l = line(t.line.id, t.line.version);
        const shown = l ? String(l.doc.published ?? l.doc.text ?? "") : "";
        return (
          <li key={n} className="rounded-md border border-base-600/40 p-2">
            <span className="font-mono text-small font-semibold">{n}</span>
            {shown ? <Quote>{shown}</Quote> : null}
            <dl>
              <Kv label="Line">{refText(t.line)}</Kv>
              <Kv label="Identity">{refText(t.identity)}</Kv>
              <Kv label="Scene">{refText(t.scene)}</Kv>
              <Kv label="Frame">{refText(t.frame)}</Kv>
              <Kv label="Pose">{t.pose ? refText(t.pose) : "none: the model's own stance"}</Kv>
              <Kv label="Background">{t.background ? <a href={`#bg-${t.background}`} className="underline decoration-base-600 underline-offset-2">{t.background}</a> : "not chosen yet"}</Kv>
            </dl>
            <Text label="Alt text" value={t.alt} />
          </li>
        );
      })}
    </ol>
  );
}

/** Approve a draft file or retire an approved one. A refusal (409) is argus-mint's message, word for word. */
function Decision({ projectId, file, off, onDone }: { projectId: string; file: ProjectFile; off: string | null; onDone: () => void }) {
  const [by, setBy] = useState(readReviewer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = catalogueAction(file.status);
  if (!action) return <p className="text-small text-text-muted">Retired: kept so what was made from it still verifies.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${INPUT} max-w-52`} aria-label="Your name, recorded with the decision" placeholder="Your name" value={by} onChange={(e) => setBy(e.target.value)} disabled={Boolean(off)} />
        <Button
          small
          tone={action === "approve" ? "primary" : "danger"}
          disabled={Boolean(off) || busy || !by.trim()}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              saveReviewer(by.trim());
              await reviewProjectFile(projectId, file.kind, file.id, file.version, action, by.trim(), file.hash);
              onDone();
            } catch (e) {
              // A file saved since the page loaded is stopped here, before argus-mint is asked.
              if (e instanceof ReviewedContentChanged) setError(e.message);
              else setError(`argus-mint refused: ${e instanceof Error ? e.message : String(e)}`);
            } finally {
              setBusy(false);
            }
          }}
        >
          {action === "approve" ? "Approve" : "Retire"} {refText(file)}
        </Button>
        {busy ? <Spinner /> : null}
      </div>
      {error ? (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}

function FileCard({
  projectId,
  file,
  detail,
  choices,
  off,
  reload,
}: {
  projectId: string;
  file: ProjectFile;
  detail: ProjectDetail;
  choices: Choices | null;
  off: string | null;
  reload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const approvedBy = typeof file.doc.approved_by === "string" ? file.doc.approved_by : null;
  return (
    <Card as="article" className="space-y-3">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-display text-small font-semibold">{refText(file)}</h3>
        <CatalogueBadge status={file.status} />
        <code className="text-caption text-text-muted">{file.file}</code>
        <span className="ml-auto">
          <Hash value={file.hash} />
        </span>
      </header>
      {approvedBy ? (
        <p className="text-caption text-text-muted">
          Approved by {approvedBy}, {when(typeof file.doc.approved_at === "string" ? file.doc.approved_at : null)}
        </p>
      ) : null}
      <DocBody file={file} detail={detail} />
      {file.kind === "identity" && file.doc.presence === "embodied" ? (
        <div className="rounded-md border border-base-600/40 p-3">
          <TrainingPanel projectId={projectId} file={file} />
        </div>
      ) : null}
      <details className="text-small">
        <summary className="cursor-pointer text-text-secondary hover:text-text-primary">SingGuard</summary>
        <div className="mt-2">
          <Verdicts file={file} checks={detail.checks} />
        </div>
      </details>
      <details className="text-small">
        <summary className="cursor-pointer text-text-secondary hover:text-text-primary">The file as argus-mint sent it</summary>
        <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-base-900 p-2 text-caption">{JSON.stringify(docForDisplay(file.doc), null, 2)}</pre>
      </details>
      <div className="flex flex-wrap items-start gap-3 border-t border-base-600/40 pt-3">
        <Decision projectId={projectId} file={file} off={off} onDone={reload} />
        {WRITTEN_ELSEWHERE[file.kind] ? (
          <p className="text-small text-text-muted">{WRITTEN_ELSEWHERE[file.kind]}</p>
        ) : !editing ? (
          <Button small disabled={Boolean(off) || !choices} onClick={() => setEditing(true)} title={off ?? undefined}>
            {file.status === "draft" ? "Edit" : "Edit as a new version"}
          </Button>
        ) : null}
      </div>
      {editing && choices ? (
        <FileEditor
          projectId={projectId}
          detail={detail}
          kind={file.kind}
          file={file}
          choices={choices}
          disabled={off}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}
    </Card>
  );
}

function KindSection({
  projectId,
  kind,
  title,
  one,
  detail,
  choices,
  off,
  reload,
}: {
  projectId: string;
  kind: ProjectKind;
  title: string;
  one: string;
  detail: ProjectDetail;
  choices: Choices | null;
  off: string | null;
  reload: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const files = filesOf(detail, kind);
  // One project.yaml: the project file is edited, never added beside. A pose isn't written here (WRITTEN_ELSEWHERE).
  const canAdd = kind !== "project" && !WRITTEN_ELSEWHERE[kind];
  return (
    <section id={`kind-${kind}`} aria-labelledby={`kind-${kind}-title`} className="scroll-mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`kind-${kind}-title`} className="font-display text-subheading font-semibold">
          {title} <span className="text-small font-normal text-text-muted">({files.length})</span>
        </h2>
        {canAdd && !adding ? (
          <Button small disabled={Boolean(off) || !choices} title={off ?? undefined} onClick={() => setAdding(true)}>
            New {one}
          </Button>
        ) : null}
      </div>
      {adding && choices ? (
        <FileEditor
          projectId={projectId}
          detail={detail}
          kind={kind}
          choices={choices}
          disabled={off}
          onSaved={() => {
            setAdding(false);
            reload();
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {WRITTEN_ELSEWHERE[kind] && files.length === 0 ? <p className="text-small text-text-muted">{WRITTEN_ELSEWHERE[kind]}</p> : null}
      {files.length === 0 ? <p className="text-small text-text-muted">None yet.</p> : null}
      {files.map((f) => (
        <FileCard key={fileKey(f)} projectId={projectId} file={f} detail={detail} choices={choices} off={off} reload={reload} />
      ))}
    </section>
  );
}

/**
 * The project's own frames (`<project>/<name>`), as `GET /frames` labels them (`project`, wire 1.16). They are
 * reviewed like any frame, on their catalogue pages; the project file's "Frames" names the ones teasers may use.
 */
function OwnFrames({ projectId, frames, error }: { projectId: string; frames: FrameInfo[] | null; error: string | null }) {
  const own = frames ? groupFrames(frames, projectId).own : [];
  return (
    <section id="frames" className="scroll-mt-4">
      <SectionTitle className="mb-2">This project&apos;s own frames</SectionTitle>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!frames && !error ? <Spinner /> : null}
      {frames && own.length === 0 ? <p className="text-small text-text-muted">None: its teasers use global frames.</p> : null}
      {own.length ? (
        <ul className="space-y-2">
          {own.map((f) => (
            <li key={refValue(f.frame)}>
              <Card>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={catalogueHref("frame", f.frame.id, f.frame.version)} className="font-mono text-small underline decoration-base-600 underline-offset-2">
                    {refText(f.frame)}
                  </Link>
                  <CatalogueBadge status={f.frame.status} />
                  <Hash value={f.hash} />
                  <span className="text-caption text-text-muted">{f.file}</span>
                  {f.frame.effects?.length ? <span className="text-caption text-text-muted">{f.frame.effects.length} effect(s) on the art</span> : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Detail() {
  const { id } = useParams<{ id: string }>();
  const [tokenEpoch, setTokenEpoch] = useState(0);
  useEffect(() => onTokenChange(() => setTokenEpoch((n) => n + 1)), []);
  const project = useLoad(() => getProject(id), [id, tokenEpoch]);
  const backgrounds = useLoad(() => getBackgrounds(id), [id]);
  const lists = useLoad(async () => {
    const [frames, templates] = await Promise.all([getFrames(), getTemplates()]);
    return { frames, templates };
  });
  const choices: { data: Choices | null; error: string | null } = editorChoices(lists, backgrounds);
  const off = useAuthoring();
  if (project.error && !project.data) return <Notice tone="error">{project.error}</Notice>;
  if (!project.data) return <PageLoading title="Teaser project" />;
  const detail = project.data;
  const own = projectFile(detail);
  const title = own ? String(own.doc.title ?? id) : id;
  return (
    <>
      <p className="mb-1 text-caption">
        <Link href="/projects" className="text-text-muted hover:text-text-secondary">
          ← Projects
        </Link>
      </p>
      <PageTitle
        aside={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {own ? <CatalogueBadge status={own.status} /> : null}
            <Link
              href={`/projects/${encodeURIComponent(id)}/tracker`}
              className="text-small text-text-secondary underline decoration-base-600 underline-offset-2 hover:text-text-primary"
            >
              Tracker and teaser drafts
            </Link>
            <DocLink topic="projects">About teaser projects</DocLink>
          </div>
        }
      >
        {title} <span className="text-small font-normal text-text-muted">({id})</span>
      </PageTitle>
      <p className="mb-4 max-w-3xl text-small text-text-secondary">
        A teaser project&apos;s files and their review. Each file is a draft, then approved, then retired; a change is a new version. argus-mint
        checks every save, and nothing renders from a file until it is approved. Statuses, checks and verdicts are argus-mint&apos;s.{" "}
        <DocLink topic="project-review">How a file is approved</DocLink>
      </p>
      {off ? <p className="mb-4 text-small text-text-muted">{off}</p> : null}
      <nav aria-label="Kinds of file" className="mb-4 flex flex-wrap gap-1">
        {PROJECT_KINDS.map(({ kind, title: label }) => (
          <a key={kind} href={`#kind-${kind}`} className="rounded-md px-2.5 py-1.5 text-small text-text-secondary hover:bg-base-700 hover:text-text-primary">
            {label} ({filesOf(detail, kind).length})
          </a>
        ))}
        <a href="#frames" className="rounded-md px-2.5 py-1.5 text-small text-text-secondary hover:bg-base-700 hover:text-text-primary">
          Frames
        </a>
        <a href="#backgrounds" className="rounded-md px-2.5 py-1.5 text-small text-text-secondary hover:bg-base-700 hover:text-text-primary">
          Backgrounds
        </a>
      </nav>
      <div className="space-y-8">
        <ChecksPanel checks={detail.checks} />
        {PROJECT_KINDS.map(({ kind, title: label, one }) => (
          <KindSection key={kind} projectId={id} kind={kind} title={label} one={one} detail={detail} choices={choices.data} off={off} reload={project.reload} />
        ))}
        <OwnFrames projectId={id} frames={lists.data?.frames ?? null} error={lists.error} />
        <BackgroundsSection projectId={id} detail={detail} list={backgrounds.data} error={backgrounds.error} reload={backgrounds.reload} />
      </div>
      {project.error ? <Notice tone="error">{project.error}</Notice> : null}
      {choices.error ? <Notice tone="error">{choices.error}</Notice> : null}
    </>
  );
}

export default function ProjectView() {
  return (
    <Suspense fallback={<PageLoading title="Teaser project" />}>
      <Detail />
    </Suspense>
  );
}
