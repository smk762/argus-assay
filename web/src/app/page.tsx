"use client";

/* eslint-disable @next/next/no-img-element -- images come from argus-mint, not the Next image pipeline */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { DocLink, DraftBadge, PageTitle, useLoad } from "@/components/bits";
import { ExpandIcon } from "@/components/icons";
import { Lightbox } from "@/components/Lightbox";
import { Button, Notice, Spinner } from "@/components/ui";
import { draftImage, getDrafts } from "@/lib/api";
import { draftHref, type Filter, FILTERS, matches, parseFilter } from "@/lib/queue";
import { awaitingText, shortAddress } from "@/lib/status";
import { when } from "@/lib/time";

/**
 * The queue; `?status=` picks the filter (so a draft's Back returns to it), and reading the query needs a Suspense boundary.
 * The static export bakes only the fallback into the HTML, so the fallback carries the page's h1 too (#77).
 */
export default function QueuePage() {
  return (
    <Suspense
      fallback={
        <>
          <PageTitle>Review queue</PageTitle>
          <Spinner />
        </>
      }
    >
      <Queue />
    </Suspense>
  );
}

function Queue() {
  const [filter, setFilterState] = useState<Filter>(parseFilter(useSearchParams().get("status"), "moderator"));
  const setFilter = (f: Filter) => {
    setFilterState(f);
    window.history.replaceState(null, "", f === "moderator" ? window.location.pathname : `?status=${f}`);
  };
  const { data, error, reload } = useLoad(() => getDrafts());
  const items = (data?.items ?? []).filter((d) => matches(d, filter));
  const [big, setBig] = useState<number | null>(null);
  return (
    <>
      <PageTitle
        aside={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <DocLink topic="draft-status">What the statuses mean</DocLink>
            <DocLink topic="review">Who approves what</DocLink>
            <Button small onClick={reload}>
              Refresh
            </Button>
          </div>
        }
      >
        Review queue
      </PageTitle>
      <div role="tablist" aria-label="Filter drafts" className="mb-4 flex flex-wrap gap-1">
        {FILTERS.map((f) => {
          const count = (data?.items ?? []).filter((d) => matches(d, f.key)).length;
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => {
                setFilter(f.key);
                setBig(null);
              }}
              className={`rounded-md px-2.5 py-1.5 text-small ${filter === f.key ? "bg-interactive text-on-accent" : "bg-base-800 text-text-secondary hover:bg-base-700"}`}
            >
              {f.label} <span className="opacity-70">{data ? count : ""}</span>
            </button>
          );
        })}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!data && !error ? <Spinner /> : null}
      {data && items.length === 0 ? <p className="text-small text-text-muted">Nothing here.</p> : null}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
        {items.map((d, i) => (
          <li key={d.id} className="relative">
            <Link href={draftHref(d.id, filter)} className="block overflow-hidden rounded-lg border border-base-600/60 bg-base-800 hover:border-interactive">
              <img src={draftImage(d.id, "image", d.image_sha256)} alt={`Card image of ${d.name}`} {...(i === 0 ? { fetchPriority: "high" as const } : { loading: "lazy" as const })} className="aspect-[5/7] w-full bg-base-900 object-contain" />
              <div className="space-y-1 p-3">
                {/* The name gets the full width: beside a two-line badge it was cut to a few letters. */}
                <p className="truncate font-medium" title={d.name}>
                  {d.name}
                </p>
                <DraftBadge status={d.status} />
                <p className="text-caption text-text-muted">{(d.status === "pending" && awaitingText(d.awaiting)) || `${d.template.id} v${d.template.version}`}</p>
                <p className="text-caption text-text-muted">
                  for {shortAddress(d.to)} · {when(d.created_at)}
                </p>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setBig(i)}
              aria-label={`Enlarge ${d.name}`}
              title="Enlarge"
              className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-md bg-black/55 text-white hover:bg-black/75"
            >
              <ExpandIcon />
            </button>
          </li>
        ))}
      </ul>
      <Lightbox
        label="Card"
        index={big}
        onIndex={setBig}
        items={items.map((d) => ({
          key: d.id,
          src: draftImage(d.id, "image", d.image_sha256),
          alt: `Card image of ${d.name}`,
          caption: (
            <>
              <b>{d.name}</b> <DraftBadge status={d.status} />
              {d.status === "pending" && awaitingText(d.awaiting) ? ` · ${awaitingText(d.awaiting)}` : ""}
            </>
          ),
          actions: (
            <Link href={draftHref(d.id, filter)} className="underline">
              Open the draft
            </Link>
          ),
        }))}
      />
    </>
  );
}
