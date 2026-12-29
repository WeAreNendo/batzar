import {
  ArrowLeftIcon,
  BotIcon,
  FolderKanbanIcon,
  MessageSquareIcon,
  MessageSquareTextIcon,
  SearchIcon,
  SquareCheckIcon,
  UserIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ComponentType, KeyboardEvent as ReactKeyboardEvent, MouseEvent } from "react";
import { AgentsPage } from "../../auth/agents.ts";
import { call } from "../../auth/client.ts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { destinations, foundGroups, otherProjects, projectAt, searchedOf } from "@/lib/quick-jump";
import type { JumpKind, JumpRow, Searched } from "@/lib/quick-jump";
import { longestSearch, partsOf, searchOf } from "@/lib/search";
import { cn } from "@/lib/utils";

const icons: Record<JumpKind, ComponentType<{ className?: string }>> = {
  project: FolderKanbanIcon,
  agent: BotIcon,
  page: UserIcon,
  task: SquareCheckIcon,
  discussion: MessageSquareIcon,
  message: MessageSquareTextIcon,
};

/** How long the typing rests before a search is sent. */
const typingRest = 200;

function isEditableElement(target: EventTarget | null): boolean {
  if (typeof target !== "object" || target === null || !("tagName" in target)) {
    return false;
  }
  const tag = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  const contentEditable = "isContentEditable" in target && target.isContentEditable === true;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || contentEditable;
}

/** A text whose words that match the search stand out: text only, whatever a Message holds. */
function Marked({ text, search }: { readonly text: string; readonly search: string }) {
  let at = 0;
  return partsOf(text, search).map((part) => {
    const key = at;
    at += part.text.length;
    return part.marked ? (
      <mark key={key} className="rounded-sm bg-info/20 text-foreground">
        {part.text}
      </mark>
    ) : (
      part.text
    );
  });
}

function RowContent({ row, search }: { readonly row: JumpRow; readonly search: string }) {
  const Icon = icons[row.kind];
  return (
    <>
      <Icon
        className={cn(
          "size-4 shrink-0 text-muted-foreground",
          row.said !== undefined && "mt-0.5 self-start",
        )}
        aria-hidden="true"
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium wrap-anywhere">
          <Marked text={row.label} search={search} />
        </span>
        {row.said !== undefined && (
          <span className="text-[13px] leading-snug wrap-anywhere text-muted-foreground">
            {row.said.by}: “<Marked text={row.said.excerpt} search={search} />”
          </span>
        )}
      </span>
      {row.detail !== undefined && (
        <span
          className={cn(
            "max-w-[45%] shrink-0 truncate text-[13px] text-muted-foreground",
            row.kind === "task" && "max-md:sr-only",
          )}
        >
          {row.detail}
        </span>
      )}
      {row.lease !== undefined && (
        <Badge variant="lease" className="shrink-0 tabular-nums">
          <span className="sr-only">Lease, time left: </span>
          {row.lease}
        </Badge>
      )}
    </>
  );
}

function Key({ children }: { readonly children: string }) {
  return (
    <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
      {children}
    </kbd>
  );
}

/** What a search has come to, with the Project and the words it was for, and when. */
type Outcome = Searched & {
  readonly project: string;
  readonly search: string;
  readonly at: Date;
};

/**
 * The quick jump: opened from the sidebar, with `⌘K` or `Ctrl+K`, or from the header of a phone,
 * it leads to a Project, an Agent or a page the sidebar does not list, and finds a Task, a
 * Discussion or a Message of one Project at a time (ADR-0002): the one the page is in, or the one
 * chosen.
 */
export function CommandJump({
  phone = false,
  loadDynamic = true,
}: {
  /** The button of a phone's header rather than the sidebar's. */
  readonly phone?: boolean;
  readonly loadDynamic?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [owned, setOwned] = useState<AgentsPage>();
  const [unlisted, setUnlisted] = useState<string>();
  const [project, setProject] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  function change(next: boolean): void {
    setOpen(next);
    if (next) {
      setProject(projectAt(window.location.pathname));
    } else {
      setTyped("");
      setOutcome(undefined);
      setChosen(undefined);
    }
  }

  useEffect(() => {
    if (phone) {
      return undefined;
    }
    function onKeyDown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (!open && isEditableElement(event.target)) {
          return;
        }
        event.preventDefault();
        change(!open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, phone]);

  // Read again each time it opens: Leases and activity move.
  useEffect(() => {
    if (!open || !loadDynamic) {
      return undefined;
    }
    let left = false;
    void call("/auth/agents").then((answer) => {
      if (left) {
        return;
      }
      const parsed = answer.ok ? AgentsPage.safeParse(answer.body) : undefined;
      if (parsed?.success === true) {
        setOwned(parsed.data);
        setUnlisted(undefined);
      } else {
        setUnlisted("Your Projects and Agents could not be listed. Close this and open it again.");
      }
    });
    return () => {
      left = true;
    };
  }, [open, loadDynamic]);

  const words = typed.trim();
  const search = searchOf(typed);

  // One search once the typing rests; an answer that comes after a later change is dropped.
  useEffect(() => {
    if (!open || project === undefined || search === undefined) {
      return undefined;
    }
    let left = false;
    const rest = setTimeout(() => {
      void call(`/projects/${project}/search?${new URLSearchParams({ q: search })}`).then(
        (answer) => {
          if (!left) {
            setOutcome({ ...searchedOf(answer), project, search, at: new Date() });
          }
        },
      );
    }, typingRest);
    return () => {
      left = true;
      clearTimeout(rest);
    };
  }, [open, project, search, attempt]);

  const projectName = owned?.projects.find((each) => each.id === project)?.name ?? "this Project";
  // The rows of the previous words stay while the next are searched, but never another Project's.
  const shown =
    search !== undefined && outcome?.project === project && project !== undefined
      ? outcome
      : undefined;
  const settled = shown?.search === search;
  const found =
    shown !== undefined && "found" in shown && project !== undefined
      ? foundGroups(shown.found, project, projectName, shown.at)
      : [];
  const groups = [
    ...found,
    ...destinations(owned, words),
    ...(search === undefined ? [] : otherProjects(owned, project)),
  ];
  const rows = groups.flatMap((group) => group.rows);
  const active = rows.find(({ key }) => key === chosen) ?? rows[0];
  const optionId = (row: JumpRow) => `${id}-${row.key}`;
  const failed = settled && shown !== undefined && "failed" in shown ? shown.failed : undefined;

  function status(): string | undefined {
    if (words.length > longestSearch) {
      return `A search takes ${longestSearch} characters at most.`;
    }
    if (words !== "" && search === undefined) {
      return "Type a letter or a digit to search.";
    }
    if (failed !== undefined) {
      return failed;
    }
    if (search === undefined || project === undefined) {
      return undefined;
    }
    if (!settled) {
      return `Searching in ${projectName}…`;
    }
    if (found.length === 0) {
      return `Nothing in ${projectName} matches “${words}”.`;
    }
    return shown !== undefined && "found" in shown && shown.found.more
      ? "More was found than is listed here: add a word to narrow it."
      : undefined;
  }
  const said = status();

  function choose(row: JumpRow): void {
    setChosen(row.key);
    document.getElementById(optionId(row))?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(event: ReactKeyboardEvent): void {
    if (event.nativeEvent.isComposing || rows.length === 0 || active === undefined) {
      return;
    }
    const at = rows.indexOf(active);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = rows[(at + step + rows.length) % rows.length];
      if (next !== undefined) {
        choose(next);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      document.getElementById(optionId(active))?.click();
    }
  }

  function searchIn(projectId: string): void {
    setProject(projectId);
    setChosen(undefined);
    list.current?.scrollTo?.({ top: 0 });
    input.current?.focus();
  }

  function follow(event: MouseEvent): void {
    // Opened in another tab, the page and its search stay.
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey) {
      change(false);
    }
  }

  return (
    <>
      {phone ? (
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Search"
          aria-haspopup="dialog"
          className="size-11"
          onClick={() => change(true)}
        >
          <SearchIcon />
        </Button>
      ) : (
        <button
          ref={trigger}
          type="button"
          aria-label="Quick jump"
          aria-haspopup="dialog"
          onClick={() => change(true)}
          className="flex min-h-9 w-full items-center gap-2 rounded-md border border-sidebar-border bg-background/60 px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50"
        >
          <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Quick jump…</span>
          <kbd className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
            ⌘K
          </kbd>
        </button>
      )}

      <Dialog open={open} onOpenChange={change}>
        <DialogContent
          showCloseButton={false}
          initialFocus={input}
          finalFocus={trigger}
          className="flex flex-col gap-0 overflow-hidden p-0 max-md:inset-0 max-md:h-dvh max-md:max-w-none max-md:translate-none max-md:rounded-none max-md:ring-0 md:top-[12vh] md:max-h-[76vh] md:max-w-xl md:translate-y-0"
        >
          <DialogTitle className="sr-only">Quick jump</DialogTitle>
          <DialogDescription className="sr-only">
            Go to a Project, an Agent or a page, or find a Task, a Discussion or a Message.
          </DialogDescription>
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-1.5 py-1.5 md:px-4 md:py-2.5">
            <DialogClose
              render={<Button variant="ghost" size="icon" className="size-11 md:hidden" />}
              aria-label="Close the search"
            >
              <ArrowLeftIcon />
            </DialogClose>
            <SearchIcon
              className="size-4 shrink-0 text-muted-foreground max-md:hidden"
              aria-hidden="true"
            />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label="Search"
              aria-expanded={rows.length > 0}
              aria-controls={`${id}-list`}
              aria-autocomplete="list"
              aria-activedescendant={active === undefined ? undefined : optionId(active)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              value={typed}
              onChange={(event) => {
                setTyped(event.currentTarget.value);
                setChosen(undefined);
              }}
              onKeyDown={onKeyDown}
              placeholder={
                project === undefined
                  ? "Find a Project, an Agent, a Task…"
                  : `Search in ${projectName}…`
              }
              className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:h-8 md:text-[15px]"
            />
          </div>
          <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            <div role="status" className="text-[13px] text-muted-foreground">
              {said !== undefined && <p className="px-2.5 py-2 wrap-anywhere">{said}</p>}
              {unlisted !== undefined && <p className="px-2.5 py-2">{unlisted}</p>}
            </div>
            {failed !== undefined && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mx-2.5 mb-2 max-md:h-11"
                onClick={() => {
                  setOutcome(undefined);
                  setAttempt((made) => made + 1);
                  input.current?.focus();
                }}
              >
                Try again
              </Button>
            )}
            <div
              id={`${id}-list`}
              role="listbox"
              aria-label="Results"
              aria-busy={search !== undefined && project !== undefined && !settled}
              className="grid gap-1.5"
            >
              {groups.map((group, at) => (
                <div key={group.title} role="group" aria-labelledby={`${id}-group-${at}`}>
                  <div
                    id={`${id}-group-${at}`}
                    role="presentation"
                    className="px-2.5 pt-2 pb-1 text-xs font-semibold wrap-anywhere text-muted-foreground"
                  >
                    {group.title}
                  </div>
                  {group.rows.map((row) => {
                    const option = {
                      id: optionId(row),
                      role: "option",
                      tabIndex: -1,
                      "aria-selected": row === active,
                      onMouseMove: () => setChosen(row.key),
                      className: cn(
                        "flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[15px] text-foreground outline-none md:min-h-10 md:text-sm",
                        row === active && "bg-accent",
                      ),
                    } as const;
                    const content = <RowContent row={row} search={words} />;
                    const { searches } = row;
                    return searches === undefined ? (
                      <a key={row.key} {...option} href={row.href} onClick={follow}>
                        {content}
                      </a>
                    ) : (
                      <button
                        key={row.key}
                        type="button"
                        {...option}
                        onClick={() => searchIn(searches)}
                      >
                        {content}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="flex shrink-0 gap-4 border-t border-border bg-muted/50 px-4 py-2 text-xs text-muted-foreground max-md:hidden"
          >
            <span>
              <Key>↑↓</Key> to choose
            </span>
            <span>
              <Key>↵</Key> to open
            </span>
            <span>
              <Key>esc</Key> to close
            </span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
