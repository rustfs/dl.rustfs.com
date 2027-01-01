import type { Metadata } from "next";
import type { Project } from "@/projects.config";

export const downloadOrigin = "https://dl.rustfs.com";

export function downloadUrl(project?: Project) {
  return project ? `${downloadOrigin}/${project.repo}/` : `${downloadOrigin}/`;
}

export function downloadMetadata(project?: Project): Metadata {
  const title = project
    ? `RustFS ${project.title} releases and downloads`
    : "RustFS downloads | Server, Console and CLI releases";
  const description = project?.description ??
    "Find official RustFS Server, Console and CLI downloads, browse previous versions and open the setup guide for each project.";
  const url = downloadUrl(project);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", title, description, url, siteName: "RustFS Download Center" },
    twitter: { card: "summary", title, description, site: "@rustfsofficial" },
  };
}
