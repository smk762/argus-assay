import type { Metadata } from "next";

import { pageMetadata, siteTitle } from "@/lib/siteMetadata";
import { projectParams } from "@/lib/staticParams";

import TrackerView from "./TrackerView";

// Static demo only (page.live.tsx is the live build's): one exported tracker per project on the tape.
export const generateStaticParams = projectParams;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata(siteTitle(`Tracker · project ${id}`), `/projects/${encodeURIComponent(id)}/tracker/`);
}

export default function TrackerPage() {
  return <TrackerView />;
}
