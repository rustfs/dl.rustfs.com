import type { MetadataRoute } from "next";
import { downloadUrl } from "@/lib/download-metadata";
import { projects } from "@/projects.config";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: downloadUrl() },
    ...projects.map((project) => ({ url: downloadUrl(project) })),
  ];
}
