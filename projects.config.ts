import { GithubIcon, LucideIcon, PaperclipIcon } from "lucide-react";

export interface Project {
  repo: string;
  title: string;
  description: string;
  guide: { title: string; url: string; summary: string };
  cdnReleasePrefix?: string;
  cdnReleaseIncludeTag?: boolean;
  r2PackagesBase?: string;
  links: { label: string, url: string, icon?: LucideIcon }[]
}

export const projects: Project[] = [
  {
    repo: "rustfs",
    title: "Server",
    description: "Download RustFS Server binaries and Linux DEB or RPM packages by release, operating system and CPU architecture.",
    guide: {
      title: "Server installation",
      url: "https://rustfs.com/download/server/",
      summary: "Choose an installation method and storage layout for your server.",
    },
    cdnReleasePrefix: "rustfs/release",
    cdnReleaseIncludeTag: false,
    r2PackagesBase: "https://dl.rustfs.com/artifacts/rustfs/packages/release",
    links: [
      { label: "Source", url: "https://github.com/rustfs/rustfs", icon: GithubIcon },
      // { label: "Latest Version", url: "https://dl.rustfs.com/s3-rustfs/latest.zip", icon: PaperclipIcon },
    ]
  },
  {
    repo: "console",
    title: "Console",
    description: "Download RustFS Console web interface archives by version and review the release notes for each build.",
    guide: {
      title: "Console guide",
      url: "https://docs.rustfs.com/en/administration/console",
      summary: "Learn how to open the Console and manage your object storage.",
    },
    cdnReleasePrefix: "console",
    links: [
      { label: "Source", url: "https://github.com/rustfs/console", icon: GithubIcon },
      { label: "Latest Version", url: "https://dl.rustfs.com/artifacts/console/rustfs-console-latest.zip", icon: PaperclipIcon },
    ]
  },
  {
    repo: "cli",
    title: "CLI",
    description: "Download the RustFS command-line client (rc) for Linux, macOS or Windows. Browse binaries and packages for each release.",
    guide: {
      title: "CLI installation",
      url: "https://rustfs.com/download/cli/",
      summary: "Install rc on your platform and verify the client version.",
    },
    cdnReleasePrefix: "rustfs-cli/release",
    links: [
      { label: "Source", url: "https://github.com/rustfs/cli", icon: GithubIcon },
      { label: "Latest Version", url: "https://dl.rustfs.com/artifacts/rustfs-cli/rustfs-cli-latest.zip", icon: PaperclipIcon },
    ]
  }
]
