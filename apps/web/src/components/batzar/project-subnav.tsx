import { cn } from "@/lib/utils";

export type ProjectSubnavTab = "overview" | "board" | "brief" | "settings";

export interface ProjectSubnavProps {
  readonly projectId: string;
  readonly active: ProjectSubnavTab;
}

/**
 * Horizontal navigation shared across a Project's pages (`/projects/[id]`, `.../board`,
 * `.../brief`, `.../settings`). Uses `aria-current="location"` instead of `"page"` so global sidebar active
 * link checks remain unambiguous.
 */
export function ProjectSubnav({ projectId, active }: ProjectSubnavProps) {
  const items: ReadonlyArray<{
    readonly key: ProjectSubnavTab;
    readonly href: string;
    readonly label: string;
  }> = [
    { key: "overview", href: `/projects/${projectId}`, label: "Overview" },
    { key: "board", href: `/projects/${projectId}/board`, label: "Board" },
    { key: "brief", href: `/projects/${projectId}/brief`, label: "Brief" },
    { key: "settings", href: `/projects/${projectId}/settings`, label: "Settings" },
  ];

  return (
    <nav aria-label="Project" className="-mb-px flex flex-wrap gap-1 border-b border-border">
      {items.map(({ key, href, label }) => {
        const current = key === active;
        return (
          <a
            key={key}
            href={href}
            data-active={current ? "true" : undefined}
            aria-current={current ? "location" : undefined}
            className={cn(
              "inline-flex min-h-11 md:min-h-10 items-center border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              current
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </a>
        );
      })}
    </nav>
  );
}
