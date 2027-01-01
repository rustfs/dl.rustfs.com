import { Button } from "@/components/ui/button";
import { ArrowUpRight, BookOpen } from "lucide-react";
import type { Project } from "@/projects.config";

export default function InstallationGuideBanner({ guide }: { guide: Project["guide"] }) {
  return (
    <section className="col-span-12 bg-background/80 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 px-6 py-5">
        <div className="flex items-center gap-3">
          <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {guide.summary}
          </p>
        </div>
        <Button asChild size="sm" variant="outline" className="gap-2">
          <a href={guide.url} target="_blank" rel="noopener">
            {guide.title}
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </Button>
      </div>
    </section>
  );
}
