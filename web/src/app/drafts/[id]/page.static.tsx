import type { Metadata } from "next";

import { pageMetadata, siteTitle } from "@/lib/siteMetadata";
import { draftParams } from "@/lib/staticParams";

import DraftView from "./DraftView";

// Static demo only (page.live.tsx is the live build's): one exported page per draft on the tape.
export const generateStaticParams = draftParams;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata(siteTitle(`Draft ${id}`), `/drafts/${encodeURIComponent(id)}/`);
}

export default function DraftPage() {
  return <DraftView />;
}
