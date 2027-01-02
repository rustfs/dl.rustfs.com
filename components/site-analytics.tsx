"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

declare global {
  interface Window {
    RustFSAnalytics?: {
      page(): void;
      track(event: "artifact_click", properties: {
        product: "server" | "cli" | "console";
        artifact_type: "zip" | "tar.gz" | "deb" | "rpm";
      }): void;
    };
  }
}

export function SiteAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    // The consent script handles first load. Track subsequent App Router navigations.
    window.RustFSAnalytics?.page();
  }, [pathname]);

  return (
    <>
      <link rel="stylesheet" href="/posthog-consent.css" precedence="default" />
      <script defer src="/posthog.js" />
      <script defer src="/posthog-consent.js" />
    </>
  );
}
