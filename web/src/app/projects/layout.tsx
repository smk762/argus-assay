import type { Metadata } from "next";

import { pageMetadata, siteTitle } from "@/lib/siteMetadata";

// The page is a client component, so its title and share card are set here.
export const metadata: Metadata = pageMetadata(siteTitle("Projects"), "/projects/");

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
