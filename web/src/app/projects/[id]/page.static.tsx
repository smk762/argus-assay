import type { Metadata } from "next";

import { pageMetadata, siteTitle } from "@/lib/siteMetadata";
import { projectParams } from "@/lib/staticParams";

import ProjectView from "./ProjectView";

// Static demo only (page.live.tsx is the live build's): one exported page per project on the tape.
export const generateStaticParams = projectParams;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata(siteTitle(`Project ${id}`), `/projects/${encodeURIComponent(id)}/`);
}

export default function ProjectPage() {
  return <ProjectView />;
}
