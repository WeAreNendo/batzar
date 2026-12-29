import { SearchIcon } from "lucide-react";
import { useRef, useState } from "react";
import { call } from "../auth/client.ts";
import { joinedByName, waitlistAddress, WaitlistPage, waitlistPath } from "../auth/waitlist.ts";
import type { WaitlistEntry, WaitlistTab } from "../auth/waitlist.ts";
import { BusyButton } from "@/components/batzar/busy-button";
import { EmptyState } from "@/components/batzar/empty-state";
import { menuItem, MoreMenu } from "@/components/batzar/more-menu";
import { RelativeTime } from "@/components/batzar/relative-time";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { toast, Toaster } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Action = "admit" | "remove";

/** What the Operator asked to do, which one dialog confirms. */
interface Asked {
  readonly action: Action;
  readonly entries: ReadonlyArray<WaitlistEntry>;
  /** The emails left when the dialog opened, so that its text stays true to it while it fades. */
  readonly emailsLeft: number;
}

/** From how many entries on the page a search helps. */
const searchedFrom = 20;

/** "1 address", "2 addresses". */
function addresses(count: number): string {
  return `${String(count)} ${count === 1 ? "address" : "addresses"}`;
}

/** Who waits and what can still be sent today, in one line. */
function summary({ waiting_count: waiting, invitation_emails_left: left }: WaitlistPage): string {
  const who =
    waiting === 0
      ? "No address waits for an account."
      : `${addresses(waiting)} ${waiting === 1 ? "waits" : "wait"} for an account.`;
  const emails =
    left === 0
      ? "No email left today."
      : `${String(left)} ${left === 1 ? "email" : "emails"} left today.`;
  return `${who} ${emails}`;
}

/** What confirming does, in one or two sentences. */
function consequence({ action, entries, emailsLeft }: Asked): string {
  const alone = entries.length === 1;
  if (action === "remove") {
    if (entries.some((entry) => entry.admitted)) {
      return "Its entry is erased and its Admission withdrawn: it cannot create an account any more unless it is admitted again or invited to a Workspace.";
    }
    return alone
      ? "Its entry and its note are erased. Nothing is sent, and it may join the Waitlist again."
      : "Their entries and their notes are erased. Nothing is sent, and they may join the Waitlist again.";
  }
  if (emailsLeft >= entries.length) {
    return `An email asks ${alone ? "this" : "each"} address to create its account. It goes out now and cannot be taken back.`;
  }
  if (alone) {
    return "It can create its account at once. No email is left today, so the one that says so goes later, without you.";
  }
  if (emailsLeft === 0) {
    return "They can create their accounts at once. No email is left today, so the ones that say so go later, without you.";
  }
  return `They can create their accounts at once. ${
    emailsLeft === 1 ? "1 email is" : `${String(emailsLeft)} emails are`
  } left today: the others go later, without you.`;
}

/** What the page announces once a choice was carried out. */
interface Outcome {
  readonly type: "success" | "warning" | "error";
  readonly title: string;
  readonly description?: string;
}

/** What came of a choice, in one title and, when it was not all done, one more line. */
function outcome(
  action: Action,
  counts: { done: number; gone: number; failed: number },
  readAgain: boolean,
): Outcome {
  const { done, gone, failed } = counts;
  const did = action === "admit" ? "admitted" : "removed";
  const said = [
    ...(done > 0 ? [`${addresses(done)} ${did}.`] : []),
    ...(gone > 0
      ? [`${addresses(gone)} ${gone === 1 ? "was" : "were"} no longer on the list.`]
      : []),
    ...(failed > 0 ? [`${addresses(failed)} could not be ${did}: the reason is on the list.`] : []),
    ...(readAgain
      ? []
      : ["The Waitlist could not be read again. Reload the page to see it as it is now."]),
  ];
  const [title = "", ...rest] = said;
  return {
    type: failed > 0 ? "error" : readAgain ? "success" : "warning",
    title,
    ...(rest.length > 0 && { description: rest.join(" ") }),
  };
}

function matchesQuery(entry: WaitlistEntry, needle: string): boolean {
  return [entry.email, entry.note ?? "", joinedByName(entry.joined_by)].some((text) =>
    text.toLowerCase().includes(needle),
  );
}

/** When an entry joined, or when it was admitted and told so. */
function EntryTimes({ entry }: { entry: WaitlistEntry }) {
  const { admitted_at: admittedAt, email_sent_at: sentAt } = entry;
  if (admittedAt === null) {
    return (
      <>
        {joinedByName(entry.joined_by)}, <RelativeTime date={entry.joined_at} />
      </>
    );
  }
  const minute = 60_000;
  if (sentAt !== null && Date.parse(sentAt) - Date.parse(admittedAt) < minute) {
    return (
      <>
        Admitted and emailed <RelativeTime date={sentAt} prefix="on" />
      </>
    );
  }
  return (
    <>
      Admitted <RelativeTime date={admittedAt} prefix="on" />
      {sentAt !== null && (
        <>
          , emailed <RelativeTime date={sentAt} prefix="on" />
        </>
      )}
    </>
  );
}

/** What an entry says: its address, its times, what is out of the ordinary, and its note. */
function EntryText({ entry }: { entry: WaitlistEntry }) {
  return (
    <span className="grid min-w-0 gap-1.5">
      <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm text-muted-foreground">
        <span className="min-w-0 text-[0.9375rem] font-semibold wrap-anywhere text-foreground">
          {entry.email}
        </span>{" "}
        <span>
          <EntryTimes entry={entry} />
        </span>{" "}
        {entry.verified === false && <span>Address not verified</span>}{" "}
        {entry.admitted && !entry.email_sent && <span>Email waits for room</span>}
      </span>{" "}
      {entry.note === null ? (
        <span className="text-sm text-muted-foreground">No note.</span>
      ) : (
        <span className="max-w-155 text-[0.9375rem]/normal wrap-anywhere whitespace-pre-line">
          {entry.note}
        </span>
      )}
    </span>
  );
}

/** Why the last try failed on an entry, under what the entry says. */
function Reason({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="mt-1.5 text-sm wrap-anywhere text-destructive">
      {children}
    </p>
  );
}

const row = "flex items-start gap-3.5 px-4 py-4 sm:px-5";

/** An address that waits, whose whole text checks it. */
function WaitingEntry({
  entry,
  checked,
  reason,
  onToggle,
}: {
  entry: WaitlistEntry;
  checked: boolean;
  reason: string | undefined;
  onToggle: (checked: boolean) => void;
}) {
  const box = `${entry.id}-box`;
  const why = `${entry.id}-reason`;
  return (
    <li id={entry.id} className={row}>
      <Checkbox
        id={box}
        checked={checked}
        onCheckedChange={onToggle}
        aria-describedby={reason === undefined ? undefined : why}
        className="mt-0.75 size-4.5"
      />
      <div className="min-w-0 flex-1">
        <label htmlFor={box} className="block cursor-pointer">
          <EntryText entry={entry} />
        </label>
        {reason !== undefined && <Reason id={why}>{reason}</Reason>}
      </div>
    </li>
  );
}

function AdmittedEntry({
  entry,
  reason,
  onRemove,
}: {
  entry: WaitlistEntry;
  reason: string | undefined;
  onRemove: () => void;
}) {
  return (
    <li id={entry.id} className={row}>
      <div className="min-w-0 flex-1">
        <EntryText entry={entry} />
        {reason !== undefined && <Reason id={`${entry.id}-reason`}>{reason}</Reason>}
      </div>
      <div className="-my-1.5 -mr-2 shrink-0">
        <MoreMenu label={`More actions for ${entry.email}`}>
          <DropdownMenuItem className={menuItem} variant="destructive" onClick={onRemove}>
            Remove…
          </DropdownMenuItem>
        </MoreMenu>
      </div>
    </li>
  );
}

/** The two tabs, links that the address keeps: each reads its own page. */
function WaitlistTabs({ tab }: { tab: WaitlistTab }) {
  const tabs = [
    { key: "waiting", label: "Waiting" },
    { key: "admitted", label: "Admitted" },
  ] as const;
  return (
    <nav aria-label="Waitlist" className="flex gap-1 border-b">
      {tabs.map(({ key, label }) => (
        <a
          key={key}
          href={waitlistAddress(key)}
          aria-current={key === tab ? "location" : undefined}
          className={cn(
            "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-10",
            key === tab
              ? "border-foreground text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

/** What the list says when it holds nothing. */
function EmptyList({ tab, older }: { tab: WaitlistTab; older: boolean }) {
  if (older) {
    return (
      <EmptyState
        title="No older entries"
        description="The entries that were on this page are gone."
      />
    );
  }
  return tab === "waiting" ? (
    <EmptyState
      title="Nobody is waiting"
      description="An address that joins the Waitlist or signs up without an invitation lands here."
    />
  ) : (
    <EmptyState
      title="No admitted address"
      description="An address you admit stays here until it creates its account."
    />
  );
}

/**
 * The Operator's Waitlist (ADR-0033): the addresses that wait, admitted or removed several at once
 * after one confirmation, and those admitted that have no account yet.
 */
export function WaitlistAdmissions({
  initial,
  tab = "waiting",
  cursor,
}: {
  initial: WaitlistPage;
  tab?: WaitlistTab;
  cursor?: string;
}) {
  const [page, setPage] = useState(initial);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  /** Why the last try failed, by entry. */
  const [reasons, setReasons] = useState<ReadonlyMap<string, string>>(new Map());
  // Kept once the dialog closes, so that its text stays while it fades.
  const [asked, setAsked] = useState<Asked>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  // The entry that takes the focus when the dialog closes on a change: the button that opened it
  // may be gone. Undefined, nothing changed, and that button takes it back.
  const focusNext = useRef<string>(undefined);

  const { entries } = page;
  const searched = entries.length >= searchedFrom;
  const needle = searched ? query.trim().toLowerCase() : "";
  const shown = entries.filter((entry) => matchesQuery(entry, needle));
  const choice = entries.filter((entry) => chosen.has(entry.id));

  function toggle(id: string, checked: boolean) {
    const next = new Set(chosen);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setChosen(next);
  }

  function clear() {
    setChosen(new Set());
    setReasons(new Map());
    // The button goes with the choice.
    list.current?.focus();
  }

  function ask(action: Action, about: ReadonlyArray<WaitlistEntry>) {
    focusNext.current = undefined;
    setAsked({ action, entries: about, emailsLeft: page.invitation_emails_left });
    setOpen(true);
  }

  /** Reads the page again, or `undefined` when it cannot be read. */
  async function readAgain(): Promise<WaitlistPage | undefined> {
    const answer = await call(waitlistPath(tab, cursor));
    return WaitlistPage.safeParse(answer.ok ? answer.body : undefined).data;
  }

  async function confirm({ action, entries: about }: Asked) {
    // The button is disabled only once the page is drawn again.
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    const failed = new Map<string, string>();
    let gone = 0;
    // One after the other: each Admission takes its email from the same share.
    for (const { id } of about) {
      const path = `/auth/operator/waitlist/${encodeURIComponent(id)}`;
      const answer =
        action === "admit"
          ? await call(`${path}/admit`, {})
          : await call(path, undefined, "DELETE");
      if (!answer.ok && answer.status === 404) {
        // Another Operator removed it, or its account was created.
        gone += 1;
      } else if (!answer.ok) {
        failed.set(id, answer.message);
      }
    }
    const left = new Set(about.map(({ id }) => id).filter((id) => !failed.has(id)));
    let read = true;
    if (left.size > 0) {
      const again = await readAgain();
      read = again !== undefined;
      const now = again ?? {
        ...page,
        entries: entries.filter(({ id }) => !left.has(id)),
        waiting_count: page.waiting_count - (tab === "waiting" ? left.size : 0),
      };
      const first = shown.findIndex(({ id }) => left.has(id));
      const stays = ({ id }: WaitlistEntry) => now.entries.some((entry) => entry.id === id);
      const next = shown.slice(first).find(stays) ?? shown.slice(0, first).findLast(stays);
      focusNext.current = next?.id ?? "";
      setPage(now);
    }
    setReasons(failed);
    setChosen(tab === "waiting" ? new Set(failed.keys()) : new Set());
    running.current = false;
    setBusy(false);
    setOpen(false);
    const counts = { done: about.length - gone - failed.size, gone, failed: failed.size };
    toast.add(outcome(action, counts, read));
  }

  return (
    <Toaster>
      <p className="mt-1 text-sm text-muted-foreground tabular-nums">{summary(page)}</p>
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5">
        <WaitlistTabs tab={tab} />

        {searched && (
          <div className="relative w-full sm:w-64">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Address or note"
              aria-label="Search the entries of this page"
              className="pl-8"
            />
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
          <div
            ref={list}
            tabIndex={-1}
            role="group"
            aria-label={tab === "waiting" ? "Addresses that wait" : "Addresses admitted"}
            className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {entries.length === 0 ? (
              <EmptyList tab={tab} older={cursor !== undefined} />
            ) : shown.length === 0 ? (
              <EmptyState
                title="No matching entry"
                description="The search covers the entries of this page."
              >
                <Button type="button" variant="outline" onClick={() => setQuery("")}>
                  Clear the search
                </Button>
              </EmptyState>
            ) : (
              <ul className="divide-y rounded-xl border bg-card text-card-foreground">
                {shown.map((entry) =>
                  tab === "waiting" ? (
                    <WaitingEntry
                      key={entry.id}
                      entry={entry}
                      checked={chosen.has(entry.id)}
                      reason={reasons.get(entry.id)}
                      onToggle={(checked) => toggle(entry.id, checked)}
                    />
                  ) : (
                    <AdmittedEntry
                      key={entry.id}
                      entry={entry}
                      reason={reasons.get(entry.id)}
                      onRemove={() => ask("remove", [entry])}
                    />
                  ),
                )}
              </ul>
            )}
          </div>

          {tab === "waiting" && (
            <>
              {entries.length > 0 && (
                <div className="flex min-h-11 flex-wrap items-center gap-2">
                  {choice.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Choose the addresses to admit.</p>
                  ) : (
                    <>
                      <Button type="button" onClick={() => ask("admit", choice)}>
                        Admit {addresses(choice.length)}
                      </Button>
                      <Button type="button" variant="outline" onClick={() => ask("remove", choice)}>
                        Remove…
                      </Button>
                      <Button type="button" variant="ghost" onClick={clear}>
                        Clear
                      </Button>
                    </>
                  )}
                </div>
              )}
              {/* Reads the count of the button when it changes. */}
              <p role="status" className="sr-only">
                {choice.length > 0 && `${addresses(choice.length)} chosen`}
              </p>
            </>
          )}
          {tab === "admitted" && entries.length > 0 && (
            <p className="text-sm text-muted-foreground">
              An address leaves this list when it creates its account, or after 90 days.
            </p>
          )}
        </div>

        {(cursor !== undefined || page.next_cursor !== null) && (
          <nav aria-label="Pages of the Waitlist" className="flex flex-wrap justify-between gap-2">
            {cursor !== undefined && (
              <a href={waitlistAddress(tab)} className={buttonVariants({ variant: "outline" })}>
                Newest entries
              </a>
            )}
            {page.next_cursor !== null && (
              <a
                href={waitlistAddress(tab, page.next_cursor)}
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
            className="sm:max-w-120"
            finalFocus={() =>
              focusNext.current === undefined
                ? true
                : (document.getElementById(focusNext.current) ?? list.current)
            }
          >
            <DialogHeader>
              <DialogTitle className="leading-snug wrap-anywhere">
                {asked.action === "admit" ? "Admit" : "Remove"}{" "}
                {asked.entries.length === 1
                  ? asked.entries[0]?.email
                  : addresses(asked.entries.length)}
                ?
              </DialogTitle>
              <DialogDescription>{consequence(asked)}</DialogDescription>
            </DialogHeader>
            {asked.entries.length > 1 && (
              <ul
                // It scrolls once it is long, which the keyboard must reach.
                tabIndex={0}
                aria-label="The addresses"
                className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {asked.entries.map((entry) => (
                  <li key={entry.id} className="wrap-anywhere">
                    {entry.email}
                  </li>
                ))}
              </ul>
            )}
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />} disabled={busy}>
                Cancel
              </DialogClose>
              <BusyButton
                variant={asked.action === "admit" ? "default" : "destructive"}
                busy={busy}
                onClick={() => void confirm(asked)}
              >
                {asked.action === "admit" ? "Admit" : "Remove"}
              </BusyButton>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </Toaster>
  );
}
