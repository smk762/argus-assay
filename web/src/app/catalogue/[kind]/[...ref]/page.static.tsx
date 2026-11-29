import type { Metadata } from "next";

import { pageMetadata, siteTitle } from "@/lib/siteMetadata";
import { catalogueParams } from "@/lib/staticParams";

import CatalogueView from "./CatalogueView";

// Static demo only (page.live.tsx is the live build's): one exported page per catalogue file on the tape.
export const generateStaticParams = catalogueParams;

export async function generateMetadata({ params }: { params: Promise<{ kind: string; ref: string[] }> }): Promise<Metadata> {
  const { kind, ref } = await params;
  return pageMetadata(siteTitle(`${kind[0].toUpperCase()}${kind.slice(1)} ${ref.join("/")}`), `/catalogue/${kind}/${ref.map(encodeURIComponent).join("/")}/`);
}

export default function CatalogueDetailPage() {
  return <CatalogueView />;
}
