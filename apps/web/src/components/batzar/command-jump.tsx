import {
  BotIcon,
  FolderKanbanIcon,
  HouseIcon,
  InboxIcon,
  ListChecksIcon,
  MailIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { AgentsPage } from "../../auth/agents.ts";
import { call } from "../../auth/client.ts";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface JumpItem {
  readonly href: string;
  readonly label: string;
  readonly category: "Pages" | "Projects" | "Agents";
  readonly detail?: string | undefined;
  readonly badge?: string | undefined;
  readonly Icon: ComponentType<{ className?: string }>;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (typeof target !== "object" || target === null || !("tagName" in target)) {
    return false;
  }
  const tag = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  const contentEditable = "isContentEditable" in target && target.isContentEditable === true;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || contentEditable;
}

/**
 * Compact sidebar trigger and `⌘K` / `Ctrl+K` modal palette to jump between core Owner pages,
 * active Projects, and Agents without leaving keyboard focus.
 */
export function CommandJump({
  operator = false,
  loadDynamic = true,
}: {
  readonly operator?: boolean;
  readonly loadDynamic?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [dynamicItems, setDynamicItems] = useState<ReadonlyArray<JumpItem>>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (!open && isEditableElement(event.target)) {
          return;
        }
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || loaded || !loadDynamic) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const response = await call("/auth/agents");
      if (cancelled || !response.ok) {
        if (!cancelled) {
          setLoaded(true);
        }
        return;
      }
      const parsed = AgentsPage.safeParse(response.body);
      if (cancelled || !parsed.success) {
        if (!cancelled) {
          setLoaded(true);
        }
        return;
      }
      const projects: Array<JumpItem> = parsed.data.projects.map((project) => ({
        href: `/projects/${project.id}`,
        label: project.name,
        detail: project.slug,
        badge:
          project.active_leases !== undefined && project.active_leases > 0
            ? `${project.active_leases} Lease${project.active_leases === 1 ? "" : "s"}`
            : undefined,
        category: "Projects",
        Icon: FolderKanbanIcon,
      }));
      const agents: Array<JumpItem> = parsed.data.agents
        .filter((agent) => agent.revoked_at === null)
        .map((agent) => ({
          href: "/agents",
          label: `@${agent.handle}`,
          detail: agent.working_in?.name,
          category: "Agents",
          Icon: BotIcon,
        }));
      setDynamicItems([...projects, ...agents]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, loaded, loadDynamic]);

  const baseItems: Array<JumpItem> = [
    { href: "/home", label: "Home", category: "Pages", Icon: HouseIcon },
    { href: "/inbox", label: "Inbox", category: "Pages", Icon: InboxIcon },
    { href: "/projects", label: "Projects", category: "Pages", Icon: FolderKanbanIcon },
    { href: "/agents", label: "Agents", category: "Pages", Icon: BotIcon },
    { href: "/workspaces", label: "Workspaces", category: "Pages", Icon: UsersIcon },
    { href: "/invitations", label: "Invitations", category: "Pages", Icon: MailIcon },
    { href: "/account", label: "Your account", category: "Pages", Icon: UserIcon },
  ];
  if (operator) {
    baseItems.push({
      href: "/operator/waitlist",
      label: "Waitlist",
      category: "Pages",
      detail: "Operator",
      Icon: ListChecksIcon,
    });
  }

  const normalized = query.trim().toLowerCase();
  const filtered = [...baseItems, ...dynamicItems].filter((item) => {
    if (normalized.length === 0) {
      return true;
    }
    return (
      item.label.toLowerCase().includes(normalized) ||
      (item.detail?.toLowerCase().includes(normalized) ?? false) ||
      item.category.toLowerCase().includes(normalized)
    );
  });

  return (
    <>
      <button
        type="button"
        aria-label="Quick jump"
        onClick={() => setOpen(true)}
        className="flex min-h-9 w-full items-center gap-2 rounded-md border border-sidebar-border bg-background/60 px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50"
      >
        <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">Quick jump…</span>
        <kbd className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
          ⌘K
        </kbd>
      </button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setQuery("");
          }
        }}
      >
        <DialogContent className="max-h-[calc(100svh-2rem)] overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="sr-only">
            <DialogTitle>Quick jump</DialogTitle>
            <DialogDescription>Jump to a page, Project, or Agent.</DialogDescription>
          </DialogHeader>
          <div className="border-b border-border p-3 pr-10">
            <Input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Jump to a page, Project, or Agent…"
              aria-label="Filter destinations"
              className="border-0 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="max-h-96 overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                No matching destination.
              </p>
            ) : (
              <ul className="grid gap-0.5">
                {filtered.map((item) => {
                  const Icon = item.Icon;
                  return (
                    <li key={`${item.category}:${item.href}:${item.label}`}>
                      <a
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className="flex min-h-10 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-foreground outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <Icon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                        {item.detail !== undefined && (
                          <span className="truncate font-mono text-xs text-muted-foreground">
                            {item.detail}
                          </span>
                        )}
                        {item.badge !== undefined && (
                          <Badge variant="lease" className="shrink-0">
                            {item.badge}
                          </Badge>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
