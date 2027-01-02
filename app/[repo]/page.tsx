import ProjectHero from "@/components/projects/project-hero";
import InstallationGuideBanner from "@/components/projects/installation-guide-banner";
import ReleasesSection from "@/components/projects/releases-section";
import PageBackground from "@/components/page-background";
import { downloadMetadata } from "@/lib/download-metadata";
import { projects } from "@/projects.config";
import { fetchReleases } from "@/scripts/generate-releases";
import { Release } from "@/types";
import fs from "fs";
import { notFound } from "next/navigation";
import path from "path";

// 生成静态路径参数
export async function generateStaticParams() {
  await fetchReleases();
  return projects.map((project) => ({
    repo: project.repo,
  }));
}

type ProjectPageProps = { params: Promise<{ repo: string }> };

export async function generateMetadata({ params }: ProjectPageProps) {
  const { repo } = await params;
  const project = projects.find((item) => item.repo === repo);
  if (!project) notFound();
  return downloadMetadata(project);
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { repo } = await params;

  // 查找项目信息
  const project = projects.find((p) => p.repo === repo);

  if (!project) {
    notFound();
  }

  // 读取存储的 releases 数据
  let releases: Release[] = [];
  try {
    releases = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "data", repo, "releases.json"),
        "utf8"
      )
    );
    // The flat CDN key is shared across tags. Keep the GitHub URL scoped to
    // this release, including when rendering from an older local snapshot.
    for (const release of releases) {
      for (const asset of release.assets) {
        if (/-latest\.zip$/i.test(asset.name)) asset.cdn_url = null;
      }
    }
  } catch (error) {
    console.error("Failed to load releases data:", error);
  }

  return (
    <PageBackground className="relative">
      <div className="mx-auto flex max-w-5xl flex-col px-6 pb-16 pt-10">
        <div className="grid grid-cols-12 gap-px border border-border/60 bg-border/60">
          <ProjectHero project={project} releasesCount={releases.length} />
          <InstallationGuideBanner guide={project.guide} />
          <ReleasesSection project={project} releases={releases} />
        </div>
      </div>
    </PageBackground>
  );
}
