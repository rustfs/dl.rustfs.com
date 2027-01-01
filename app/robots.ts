import type { MetadataRoute } from "next";
import { downloadOrigin } from "@/lib/download-metadata";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${downloadOrigin}/sitemap.xml`,
  };
}
