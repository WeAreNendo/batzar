import { cn } from "@/lib/utils";

export type ProjectSubnavTab = "overview" | "board" | "brief" | "settings";

export interface ProjectSubnavProps {
  readonly projectId: string;
  readonly active: ProjectSubnavTab;
  readonly briefCount?: number | undefined;
  readonly proposalCount?: number | undefined;
}

/**
 * Horizontal navigation shared across a Project's pages (`/projects/[id]`, `.../board`,
 * `.../brief`, `.../settings`). Uses `aria-current="location"` instead of `"page"` so global sidebar active
 * link checks remain unambiguous.
 */
export function ProjectSubnav({
  projectId,
  active,
  briefCount,
  proposalCount,
}: ProjectSubnavProps) {
  const briefTotal =
    briefCount !== undefined || proposalCount !== undefined
      ? (briefCount ?? 0) + (proposalCount ?? 0)
      : undefined;

  const items: ReadonlyArray<{
    readonly key: ProjectSubnavTab;
    readonly href: string;
    readonly label: string;
    readonly count?: number | undefined;
  }> = [
    { key: "overview", href: `/projects/${projectId}`, label: "Overview" },
    { key: "board", href: `/projects/${projectId}/board`, label: "Board" },
    { key: "brief", href: `/projects/${projectId}/brief`, label: "Brief", count: briefTotal },
    { key: "settings", href: `/projects/${projectId}/settings`, label: "Settings" },
  ];

  return (
    <nav aria-label="Project" className="-mb-px flex flex-wrap gap-1 border-b border-border">
      {items.map(({ key, href, label, count }) => {
        const current = key === active;
        return (
          <a
            key={key}
            href={href}
            data-active={current ? "true" : undefined}
            aria-current={current ? "location" : undefined}
            className={cn(
              "inline-flex min-h-11 md:min-h-10 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              current
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span>{label}</span>
            {count !== undefined && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {count}
              </span>
            )}
          </a>
        );
      })}
    </nav>
  );
}
