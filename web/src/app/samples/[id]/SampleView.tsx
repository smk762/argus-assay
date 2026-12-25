"use client";

/* eslint-disable @next/next/no-img-element -- images come from argus-mint, not the Next image pipeline */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { PageLoading, PageTitle, useLoad } from "@/components/bits";
import { ExpandIcon } from "@/components/icons";
import { Lightbox } from "@/components/Lightbox";
import { StepNav } from "@/components/StepNav";
import { Card, Collapsible, Notice, Spinner } from "@/components/ui";
import { getSample, getSamples, sampleImage } from "@/lib/api";
import { catalogueHref } from "@/lib/catalogueRoute";
import { staticDemo } from "@/lib/demo";
import { step } from "@/lib/step";
import { checkpointName, loraText, SAMPLE_STATUS, statusText } from "@/lib/status";
import type { SampleJob } from "@/lib/types";

export default function SampleView() {
  // Prev and Next keep this page mounted and change only the id: keyed on it, a job's own state (the job, a failed
  // poll's error, the open enlarged image) starts fresh with each job rather than showing the last one's.
  const { id } = useParams<{ id: string }>();
  return <Sample key={id} id={id} />;
}

function Sample({ id }: { id: string }) {
  const [job, setJob] = useState<SampleJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [big, setBig] = useState<number | null>(null);
  // Prev and Next through the sample jobs, in the Samples page's order.
  const jobs = useLoad(() => getSamples(), [id]);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await getSample(id);
        if (!live) return;
        setJob(next);
        setError(null);
        if (next.status === "queued" || next.status === "running") timer = setTimeout(poll, 2000);
      } catch (e) {
        if (!live) return;
        setError(e instanceof Error ? e.message : String(e));
        // A dropped poll isn't the job failing: keep what's shown and try again.
        timer = setTimeout(poll, 5000);
      }
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id]);
  if (!job) return error ? <Notice tone="error">{error}</Notice> : <PageLoading title="Sample job" />;
  const ids = jobs.data?.items.map((j) => j.id) ?? [];
  const at = ids.indexOf(job.id);
  const nav =
    at < 0 ? null : (
      <StepNav label="Sample jobs" prev={`/samples/${ids[step(at, -1, ids.length)!]}${staticDemo() ? "/" : ""}`} next={`/samples/${ids[step(at, 1, ids.length)!]}${staticDemo() ? "/" : ""}`} n={at + 1} total={ids.length} />
    );
  const r = job.request;
  const running = job.status === "queued" || job.status === "running";
  const shown = (job.items ?? []).filter((item) => item.framed || item.art);
  return (
    <>
      <PageTitle
        aside={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {running ? <Spinner /> : null}
            {nav}
          </div>
        }
      >
        Samples of {r.template.id} v{r.template.version}
      </PageTitle>
      <p className="mb-4 text-small text-text-secondary">
        {r.frame ? (
          <>
            Framed by{" "}
            <Link className="underline" href={catalogueHref("frame", r.frame.id, r.frame.version)}>
              {r.frame.id} v{r.frame.version}
            </Link>
            .{" "}
          </>
        ) : null}
        {r.model ? <>On {checkpointName(r.model)}. </> : null}
        {r.loras?.length ? <>LoRAs: {loraText(r.loras)}. </> : null}
        {r.bio ? (
          <>
            Bios from{" "}
            <Link className="underline" href={catalogueHref("bio", r.bio.id, r.bio.version)}>
              {r.bio.id} v{r.bio.version}
            </Link>
            .{" "}
          </>
        ) : null}
        {job.items?.length ?? 0} of {r.count ?? 0} done ({statusText(SAMPLE_STATUS[job.status])}). Local only: never pinned, signed or minted.
      </p>
      {error ? <Notice tone="warning" className="mb-4">Couldn&apos;t refresh this job ({error}); retrying.</Notice> : null}
      {job.error ? <Notice tone="error" className="mb-4">{job.error}</Notice> : null}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
        {(job.items ?? []).map((item) => (
          <li key={item.n}>
            <Card className="space-y-2">
              {item.framed || item.art ? (
                <div className="relative">
                  <img src={sampleImage(job.id, item.n, item.framed ? "framed" : "art")} alt={`Sample ${item.n}`} {...(item === job.items?.[0] ? { fetchPriority: "high" as const } : { loading: "lazy" as const })} className="w-full rounded-md bg-base-900" />
                  <button
                    type="button"
                    onClick={() => setBig(shown.indexOf(item))}
                    aria-label={`Enlarge sample ${item.n}`}
                    title="Enlarge"
                    className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-md bg-black/55 text-white hover:bg-black/75"
                  >
                    <ExpandIcon />
                  </button>
                </div>
              ) : (
                <div className="flex aspect-square items-center justify-center rounded-md bg-base-900 text-small text-text-muted">no image</div>
              )}
              <p className="text-caption text-text-secondary">{Object.entries(item.variables).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
              {item.error ? <Notice tone="error">{item.error}</Notice> : null}
              {item.bio ? <p className="text-small italic">{item.bio}</p> : null}
              {item.bio_error ? <Notice tone="warning">{item.bio_error}</Notice> : null}
              {item.art && r.frame ? (
                <Link className="text-caption underline" href={`${catalogueHref("frame", r.frame.id, r.frame.version)}?sample=${job.id}&n=${item.n}`}>
                  Preview the frame on this art
                </Link>
              ) : null}
              <Collapsible title={`Attempts (${(item.attempts?.length ?? 0) + (item.bio_attempts?.length ?? 0)})`}>
                <ul className="text-caption">
                  {(item.attempts ?? []).map((a, i) => (
                    <li key={`r${i}`}>render seed {String(a.seed)}: <b>{String(a.outcome)}</b> {a.detail ? String(a.detail) : ""}</li>
                  ))}
                  {(item.bio_attempts ?? []).map((a, i) => (
                    <li key={`b${i}`}>bio: <b>{String(a.outcome)}</b> {a.detail ? `(${String(a.detail)})` : ""} {String(a.text ?? "")}</li>
                  ))}
                </ul>
                {item.prompt ? <p className="mt-1 text-caption text-text-muted">{item.prompt}</p> : null}
              </Collapsible>
            </Card>
          </li>
        ))}
        {running
          ? Array.from({ length: Math.max(0, (r.count ?? 0) - (job.items?.length ?? 0)) }, (_, i) => (
              <li key={`pending${i}`}>
                <Card className="flex aspect-[5/7] items-center justify-center text-small text-text-muted">
                  <Spinner /> &nbsp;rendering
                </Card>
              </li>
            ))
          : null}
      </ul>
      <Lightbox
        label="Sample card"
        index={big}
        onIndex={setBig}
        items={shown.map((item) => ({
          key: String(item.n),
          src: sampleImage(job.id, item.n, item.framed ? "framed" : "art"),
          alt: `Sample ${item.n}`,
          caption: (
            <>
              <b>Sample {item.n}</b> · {Object.values(item.variables).join(" · ")}
            </>
          ),
        }))}
      />
    </>
  );
}
