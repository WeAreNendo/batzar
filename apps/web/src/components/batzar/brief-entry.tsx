import { MoreHorizontalIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionDialog } from "./action-dialog.tsx";
import type { Outcome } from "./action-dialog.tsx";
import { sendForm } from "@/auth/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** A pinned entry of the Brief, as its menu and the dialog that replaces it name it. */
export interface PinnedEntry {
  readonly id: string;
  readonly title: string;
  /** The Message that corrects it, if any. */
  readonly correctedBy?: string | undefined;
}

/** A proposal that may take the place of an entry. */
export interface Choice {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
}

/**
 * Each entry has a menu of its own, and all share one dialog, so that the page holds the list of the
 * proposals once: the dialog says here how a menu opens it.
 */
let openReplace: ((entry: PinnedEntry) => void) | undefined;

const itemClass = "pointer-coarse:min-h-11";

/** What one does with a pinned entry: read its Thread and, for a Maintainer, replace or unpin it. */
export function EntryMenu({
  entry,
  thread,
  replaces,
  unpins,
}: {
  readonly entry: PinnedEntry;
  /** The address of its Message in its Thread. */
  readonly thread: string;
  readonly replaces: boolean;
  /** The identifier of the form of the page that unpins it, for a Maintainer. */
  readonly unpins?: string | undefined;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label={`More actions for “${entry.title}”`}
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem className={itemClass} render={<a href={thread} />}>
          Open the Thread
        </DropdownMenuItem>
        {replaces && (
          <DropdownMenuItem className={itemClass} onClick={() => openReplace?.(entry)}>
            Replace…
          </DropdownMenuItem>
        )}
        {unpins !== undefined && (
          <DropdownMenuItem
            className={itemClass}
            onClick={() =>
              document.querySelector<HTMLFormElement>(`form#${unpins}`)?.requestSubmit()
            }
          >
            Unpin
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What may replace an entry: its correction first, even one that the page does not list. */
function choicesFor(entry: PinnedEntry, proposals: ReadonlyArray<Choice>): ReadonlyArray<Choice> {
  if (entry.correctedBy === undefined) {
    return proposals;
  }
  const correction = proposals.find(({ id }) => id === entry.correctedBy) ?? {
    id: entry.correctedBy,
    kind: "Correction",
    title: "The correction its Author wrote",
  };
  return [correction, ...proposals.filter(({ id }) => id !== entry.correctedBy)];
}

/** Replaces a pinned entry with one of the proposals, listed by title. */
export function ReplaceDialog({
  page,
  proposals,
}: {
  /** The page of the Brief, which its form is sent to. */
  readonly page: string;
  readonly proposals: ReadonlyArray<Choice>;
}) {
  const [entry, setEntry] = useState<PinnedEntry>();
  const [open, setOpen] = useState(false);
  // One idempotency key for each time it opens, so that sending it again writes once.
  const key = useRef("");

  useEffect(() => {
    openReplace = (asked) => {
      key.current = crypto.randomUUID();
      setEntry(asked);
      setOpen(true);
    };
    return () => {
      openReplace = undefined;
    };
  }, []);

  async function send(form: FormData): Promise<Outcome> {
    form.set("intent", "replace");
    form.set("entry_id", entry?.id ?? "");
    form.set("idempotency_key", key.current);
    const sent = await sendForm(page, form);
    if (!sent.ok) {
      return { error: sent.message };
    }
    const next = new URL(sent.address, window.location.href);
    const { pathname, search } = window.location;
    window.location.assign(next.href);
    if (next.pathname === pathname && next.search === search) {
      // Only the fragment changed, which reads nothing again.
      window.location.reload();
    }
    return undefined;
  }

  const choices = entry === undefined ? [] : choicesFor(entry, proposals);
  return (
    <ActionDialog
      wide
      title="Replace the entry"
      description={`What you choose takes the place of “${entry?.title ?? ""}”.`}
      submit="Replace"
      open={open}
      onOpenChange={setOpen}
      onSubmit={send}
    >
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-medium">Replace it with</legend>
        <div className="divide-y overflow-hidden rounded-lg border">
          {choices.map((choice) => (
            <label
              key={choice.id}
              className="flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm/5 hover:bg-muted/40 has-checked:bg-primary/5"
            >
              <input
                type="radio"
                name="message_id"
                value={choice.id}
                required
                defaultChecked={choice.id === entry?.correctedBy}
                className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="font-medium wrap-anywhere">{choice.title}</span>
                <span className="text-xs text-muted-foreground">{choice.kind}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </ActionDialog>
  );
}
