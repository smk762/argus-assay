import type { Metadata } from "next";

import { pageMetadata, siteTitle } from "@/lib/siteMetadata";
import { sampleParams } from "@/lib/staticParams";

import SampleView from "./SampleView";

// Static demo only (page.live.tsx is the live build's): one exported page per sample job on the tape.
export const generateStaticParams = sampleParams;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata(siteTitle(`Sample ${id}`), `/samples/${encodeURIComponent(id)}/`);
}

export default function SampleJobPage() {
  return <SampleView />;
}
