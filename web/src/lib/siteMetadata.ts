import type { Metadata } from "next";

import { staticDemo } from "./demo";

const SITE_NAME = "Dragonhound Labs";
// Absolute origin for og:image and the canonical URL (`make pages` sets it for assay.dragonhound.dev).
// Unset, Next would resolve the image against localhost, so the share image is only emitted when the
// origin is known.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "Argus Assay in dark mode: the review queue of argus-mint cards in green frames, with filter tabs holding five cards each for pending, approved, rejected and published",
};

export const DESCRIPTION = "Review for argus-mint: card drafts, templates, frames and bios, before anything is pinned or signed.";
export const DEMO_DESCRIPTION =
  "Argus Assay, the review UI for argus-mint's provenance cards: moderator and owner approvals, the owner's card editor and the catalogue, replayed from sample data.";

/** The page's own label, then the app's name: "Library · Argus Assay demo". No label: the home page's title. */
export function siteTitle(label?: string): string {
  if (!label) return staticDemo() ? "Argus Assay demo · Dragonhound Labs" : "Argus Assay";
  return `${label} · ${staticDemo() ? "Argus Assay demo" : "Argus Assay"}`;
}

/**
 * Title, description, canonical and share-card metadata for one page. Next merges `openGraph` and
 * `twitter` shallowly, so a page that only set its title would inherit the layout's og:url ("/").
 * `path` is the page's own path with its trailing slash (the static export's URLs end in one).
 */
export function pageMetadata(title: string, path: string, description = staticDemo() ? DEMO_DESCRIPTION : DESCRIPTION): Metadata {
  return {
    title,
    description,
    ...(SITE_URL && { metadataBase: new URL(SITE_URL), alternates: { canonical: path } }),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      ...(SITE_URL && { url: path, images: [OG_IMAGE] }),
    },
    twitter: {
      card: SITE_URL ? "summary_large_image" : "summary",
      title,
      description,
      ...(SITE_URL && { images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }] }),
    },
  };
}
