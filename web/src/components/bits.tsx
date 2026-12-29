"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { docsUrl, type DocsTopic } from "@/lib/mintDocs";
import { CATALOGUE_STATUS, DRAFT_STATUS, shortHash, type Tone } from "@/lib/status";
import type { CatalogueStatus, DraftStatus } from "@/lib/types";

import { Badge, Spinner } from "./ui";

const TONE: Record<Tone, string> = {
  ok: "border-success/50 text-success",
  warning: "border-warning/50 text-warning",
  error: "border-error/50 text-error",
  info: "border-info/50 text-info",
  muted: "border-base-600 text-text-muted",
};

export function DraftBadge({ status }: { status: DraftStatus }) {
  const s = DRAFT_STATUS[status];
  return (
    <Badge status={status} className={TONE[s.tone]}>
      <span aria-hidden="true">{s.mark}</span>
      {s.label}
    </Badge>
  );
}

export function CatalogueBadge({ status }: { status: CatalogueStatus }) {
  const s = CATALOGUE_STATUS[status];
  return (
    <Badge status={status} className={TONE[s.tone]}>
      <span aria-hidden="true">{s.mark}</span>
      {s.label}
    </Badge>
  );
}

/** Any status with its mark and word (rule 7), from one of lib/status.ts's maps. */
export function StatusBadge({ s }: { s: { label: string; mark: string; tone: Tone } }) {
  return (
    <Badge className={TONE[s.tone]}>
      <span aria-hidden="true">{s.mark}</span>
      {s.label}
    </Badge>
  );
}

/** A hash shown short, full on hover, copyable. */
export function Hash({ value, chars = 10 }: { value: string; chars?: number }) {
  return (
    <code title={value} className="font-mono text-caption text-text-secondary">
      {shortHash(value, chars)}
    </code>
  );
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-heading font-semibold">{children}</h1>
      {aside}
    </div>
  );
}

/**
 * A page's heading over a spinner, for its loading render. The static export's HTML is that render, so
 * without this the hosted demo's pages ship with no h1 (#77).
 */
export function PageLoading({ title }: { title: ReactNode }) {
  return (
    <>
      <PageTitle>{title}</PageTitle>
      <Spinner />
    </>
  );
}

const sameDeps = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/**
 * Load once on mount (and when `deps` change); `reload` to refetch. The result is kept with the deps it was
 * loaded for and shown only while they still match: after draft A, draft B's page shows nothing (not A) until
 * B arrives. A failed load keeps only the same item's data (a dropped `reload` of it, as a poll makes, isn't
 * the item going away, and the poll must keep running), never another's: an error never sits next to an older
 * item's content.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []): { data: T | null; error: string | null; reload: () => void } {
  const [result, setResult] = useState<{ deps: readonly unknown[]; data: T | null; error: string | null }>({ deps, data: null, error: null });
  const [tick, setTick] = useState(0);
  const inflight = useRef(false);
  const queued = useRef(false);
  useEffect(() => {
    let live = true;
    inflight.current = true;
    load().then(
      (value) => {
        if (live) setResult({ deps, data: value, error: null });
      },
      (e: unknown) => {
        const error = e instanceof Error ? e.message : String(e);
        if (live) setResult((prev) => ({ deps, data: sameDeps(prev.deps, deps) ? prev.data : null, error }));
      },
    ).finally(() => {
      if (!live) return;
      inflight.current = false;
      if (queued.current) {
        queued.current = false;
        setTick((t) => t + 1);
      }
    });
    return () => {
      live = false;
      inflight.current = false;
      queued.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);
  // A poll that fires while the last request is still out waits for that answer, then loads again.
  // Starting a second request would drop the slow one, and a request slower than the interval would never land.
  const reload = useCallback(() => {
    if (inflight.current) {
      queued.current = true;
      return;
    }
    setTick((t) => t + 1);
  }, []);
  const current = sameDeps(result.deps, deps);
  return { data: current ? result.data : null, error: current ? result.error : null, reload };
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-small">
      <span className="mb-1 block font-medium text-text-secondary">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-caption text-text-muted">{hint}</span> : null}
    </label>
  );
}

export const INPUT =
  "w-full rounded-md border border-base-600 bg-base-900 px-2.5 py-1.5 text-small text-text-primary placeholder:text-text-muted focus:border-interactive";

/**
 * In-context help: a small link to the section of argus-mint's imported docs (/docs) that explains
 * what it sits next to. It opens in a new tab, so a half-written note or an open review keeps its place.
 */
export function DocLink({ topic, children = "How this works", className = "" }: { topic: DocsTopic; children?: ReactNode; className?: string }) {
  return (
    <a
      href={docsUrl(topic)}
      target="_blank"
      rel="noopener"
      className={`text-caption font-normal normal-case tracking-normal text-text-muted underline decoration-base-600 underline-offset-2 hover:text-text-secondary ${className}`}
    >
      {children}
      <span aria-hidden="true"> ↗</span>
      <span className="sr-only"> (argus-mint docs, opens in new tab)</span>
    </a>
  );
}
