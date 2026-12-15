import { ListChecksIcon, SearchIcon } from "lucide-react";
import { useRef, useState } from "react";
import { call } from "../auth/client.ts";
import { joinedByName, WaitlistPage, waitlistPath } from "../auth/waitlist.ts";
import type { WaitlistEntry } from "../auth/waitlist.ts";
import { VerifiedBadge, WaitlistStatusBadge } from "@/components/batzar/badges";
import { EmptyState } from "@/components/batzar/empty-state";
import { RelativeTime } from "@/components/batzar/relative-time";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast, Toaster } from "@/components/ui/toast";

type Segment = "all" | "pending" | "admitted" | "waiting";

/** What the Operator asked to do, which the dialog confirms. */
interface Asked {
  readonly action: "admit" | "remove";
  readonly entry: WaitlistEntry;
  /** The emails left when the dialog opened, so that its text stays true to it while it fades. */
  readonly emailsLeft: number;
}

/** Where an Admission's email stands: sent, or waiting for room in the share of the email cap. */
function AdmissionState({ entry }: { entry: WaitlistEntry }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <WaitlistStatusBadge admitted emailSent={entry.email_sent} />
      {entry.admitted_at !== null && (
        <span>
          Admitted <RelativeTime date={entry.admitted_at} prefix="on" />
        </span>
      )}
      {entry.email_sent_at !== null && (
        <span>
          Emailed <RelativeTime date={entry.email_sent_at} prefix="on" />
        </span>
      )}
    </p>
  );
}

function EntryItem({
  entry,
  ask,
}: {
  entry: WaitlistEntry;
  ask: (action: Asked["action"], entry: WaitlistEntry) => void;
}) {
  return (
    <li id={entry.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-6">
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 className="text-sm font-medium wrap-anywhere">{entry.email}</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {joinedByName(entry.joined_by)} · <RelativeTime date={entry.joined_at} />
          </span>
          {!entry.admitted && <WaitlistStatusBadge admitted={false} emailSent={false} />}
          {entry.verified === true && <VerifiedBadge />}
        </div>
        <p className="max-w-prose text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
          {entry.note ?? "No note: this address joined by signing up."}
        </p>
        {entry.admitted && <AdmissionState entry={entry} />}
      </div>
      <div className="flex shrink-0 gap-2">
        {!entry.admitted && (
          <Button size="sm" aria-label={`Admit ${entry.email}`} onClick={() => ask("admit", entry)}>
            Admit
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          aria-label={`Remove ${entry.email}`}
          onClick={() => ask("remove", entry)}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}

/** What confirming does, in one or two sentences. */
function consequence({ action, entry, emailsLeft }: Asked): string {
  if (action === "admit") {
    return emailsLeft > 0
      ? "An email asks this address to create its account. It goes out now and cannot be taken back."
      : "This address can create its account at once. No email is left today, so the one that tells it waits for room.";
  }
  return entry.admitted
    ? "Its entry is erased and its Admission withdrawn: it cannot create an account any more unless it is admitted again or invited to a Workspace."
    : "Its entry and its note are erased. Nothing is sent, and the address may join the Waitlist again.";
}

function matchesSegment(entry: WaitlistEntry, segment: Segment): boolean {
  if (segment === "pending") {
    return !entry.admitted;
  }
  if (segment === "admitted") {
    return entry.admitted;
  }
  if (segment === "waiting") {
    return entry.admitted && !entry.email_sent;
  }
  return true;
}

function matchesQuery(entry: WaitlistEntry, needle: string): boolean {
  if (needle === "") {
    return true;
  }
  const source = joinedByName(entry.joined_by).toLowerCase();
  return (
    entry.email.toLowerCase().includes(needle) ||
    (entry.note ?? "").toLowerCase().includes(needle) ||
    source.includes(needle)
  );
}

/**
 * Operator Waitlist (`17 B` Status-Segmented Queue, ADR-0033): status segments, live search filter,
 * daily admission-email quota banner, confirmation dialogs with focus restoration, and cursor paging.
 */
export function WaitlistAdmissions({
  initial,
  cursor,
}: {
  initial: WaitlistPage;
  cursor?: string;
}) {
  const [page, setPage] = useState(initial);
  const [segment, setSegment] = useState<Segment>("all");
  const [query, setQuery] = useState("");
  // Kept once the dialog closes, so that its text stays while it fades.
  const [asked, setAsked] = useState<Asked>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  // The entry whose first button takes the focus when the dialog closes on a change: the button
  // that opened it may be gone. Undefined, nothing changed, and that button takes it back.
  const focusNext = useRef<string>(undefined);
  const left = page.invitation_emails_left;

  const pendingCount = page.entries.filter((entry) => !entry.admitted).length;
  const admittedCount = page.entries.filter((entry) => entry.admitted).length;
  const waitingEmailCount = page.entries.filter(
    (entry) => entry.admitted && !entry.email_sent,
  ).length;

  const normalizedQuery = query.trim().toLowerCase();
  const visibleEntries = page.entries.filter(
    (entry) => matchesSegment(entry, segment) && matchesQuery(entry, normalizedQuery),
  );

  function ask(action: Asked["action"], entry: WaitlistEntry) {
    focusNext.current = undefined;
    setAsked({ action, entry, emailsLeft: left });
    setOpen(true);
  }

  /** Reads the page again; whether it could. */
  async function readAgain(): Promise<boolean> {
    const answer = await call(waitlistPath(cursor));
    const read = WaitlistPage.safeParse(answer.ok ? answer.body : undefined);
    if (read.success) {
      setPage(read.data);
    }
    return read.success;
  }

  async function confirm({ action, entry }: Asked) {
    setBusy(true);
    const path = `/auth/operator/waitlist/${encodeURIComponent(entry.id)}`;
    const answer =
      action === "admit" ? await call(`${path}/admit`, {}) : await call(path, undefined, "DELETE");
    // An entry not found is gone from the list too: another Operator removed it, or its account
    // was created.
    const missing = !answer.ok && answer.status === 404;
    const changed = answer.ok || missing;
    if (changed) {
      const index = visibleEntries.findIndex(({ id }) => id === entry.id);
      const neighbour = visibleEntries[index + 1] ?? visibleEntries[index - 1];
      focusNext.current = action === "admit" && !missing ? entry.id : (neighbour?.id ?? "");
    }
    const read = changed ? await readAgain() : true;
    setBusy(false);
    setOpen(false);
    if (!answer.ok) {
      toast.add({ type: "error", title: answer.message });
    } else {
      toast.add({
        type: "success",
        title: `${action === "admit" ? "Admitted" : "Removed"} ${entry.email}`,
      });
    }
    if (!read) {
      toast.add({
        type: "warning",
        title: "The Waitlist could not be read again. Reload the page to see it as it is now.",
      });
    }
  }

  return (
    <Toaster>
      <div className="grid gap-5">
        <div className="rounded-xl border bg-card p-4 text-sm text-card-foreground">
          <p className="font-medium tabular-nums">
            {left === 0
              ? "No Admission email left today"
              : `${left} Admission ${left === 1 ? "email" : "emails"} left today`}
          </p>
          <p className="mt-1 text-muted-foreground">
            Admissions and invitations to Workspaces share this part of the email cap, counted over
            the last 24 hours. An email that finds no room, or fails to go, waits and is tried again
            without you.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={segment}
            onValueChange={(value: unknown) => {
              if (
                value === "all" ||
                value === "pending" ||
                value === "admitted" ||
                value === "waiting"
              ) {
                setSegment(value);
              }
            }}
          >
            <TabsList className="flex-wrap">
              <TabsTrigger value="all">All ({page.entries.length})</TabsTrigger>
              <TabsTrigger value="pending">Pending ({pendingCount})</TabsTrigger>
              <TabsTrigger value="admitted">Admitted ({admittedCount})</TabsTrigger>
              <TabsTrigger value="waiting">Email waiting ({waitingEmailCount})</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-64">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter email or note…"
              aria-label="Filter Waitlist entries"
              className="h-8 pl-8"
            />
          </div>
        </div>

        <div ref={list} tabIndex={-1} className="outline-none">
          {page.entries.length === 0 ? (
            <EmptyState
              icon={ListChecksIcon}
              title={cursor === undefined ? "Nobody is waiting" : "No older entries"}
              description={
                cursor === undefined
                  ? "An address that joins the Waitlist or signs up without an invitation lands here."
                  : "The entries that were on this page are gone."
              }
            />
          ) : visibleEntries.length === 0 ? (
            <EmptyState
              icon={SearchIcon}
              title="No matching entries"
              description="Clear the status filter or search term to see all entries on this page."
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSegment("all");
                  setQuery("");
                }}
              >
                Clear filters
              </Button>
            </EmptyState>
          ) : (
            <ul className="waitlist divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
              {visibleEntries.map((entry) => (
                <EntryItem key={entry.id} entry={entry} ask={ask} />
              ))}
            </ul>
          )}
        </div>

        {(cursor !== undefined || page.next_cursor !== null) && (
          <nav aria-label="Pages of the Waitlist" className="flex justify-between gap-2">
            {cursor !== undefined && (
              <a href="/operator/waitlist" className={buttonVariants({ variant: "outline" })}>
                Newest entries
              </a>
            )}
            {page.next_cursor !== null && (
              <a
                href={`/operator/waitlist?cursor=${page.next_cursor}`}
                className={buttonVariants({ variant: "outline", className: "ml-auto" })}
              >
                Older entries
              </a>
            )}
          </nav>
        )}
      </div>

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        {asked !== undefined && (
          <DialogContent
            showCloseButton={false}
            finalFocus={() =>
              focusNext.current === undefined
                ? true
                : (document.getElementById(focusNext.current) ?? list.current)
            }
          >
            <DialogHeader>
              <DialogTitle className="leading-snug wrap-anywhere">
                {asked.action === "admit" ? "Admit" : "Remove"} {asked.entry.email}?
              </DialogTitle>
              <DialogDescription>{consequence(asked)}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />} disabled={busy}>
                Cancel
              </DialogClose>
              <Button
                variant={asked.action === "admit" ? "default" : "destructive"}
                disabled={busy}
                onClick={() => void confirm(asked)}
              >
                {asked.action === "admit" ? "Admit" : "Remove"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </Toaster>
  );
}
