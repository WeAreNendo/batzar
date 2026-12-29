import type { ComponentProps, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { BusyButton } from "./busy-button.tsx";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/**
 * What an action came to: nothing once it is done and the page is on its way to show it, the error
 * that stopped it, or, once it is done, a notice to read before the page reloads.
 */
export type Outcome = undefined | { readonly error: ReactNode } | { readonly notice: string };

/** The outcome of a change that answers the message of its refusal, or nothing once it is done. */
export async function outcomeOf(changed: Promise<string | undefined>): Promise<Outcome> {
  const error = await changed;
  return error === undefined ? undefined : { error };
}

export interface ActionDialogProps {
  /** The button that opens the dialog; omit when controlled via `open` / `onOpenChange`. */
  trigger?: ComponentProps<typeof Button>;
  title: string;
  description: ReactNode;
  /** The text of the button that runs the action. */
  submit: string;
  cancel?: string;
  destructive?: boolean;
  /** Gives a longer form more room. */
  wide?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onDone?: () => void;
  onSubmit: (form: FormData) => Promise<Outcome>;
  /** The fields of the form, if any. */
  children?: ReactNode;
}

/**
 * A button (or controlled dialog) that opens what its action needs before it runs: the fields of
 * a form, or only what confirming does. The dialog stays open while the action runs and when it is
 * refused, with what was typed and why.
 */
export function ActionDialog({
  trigger,
  title,
  description,
  submit,
  cancel = "Cancel",
  destructive = false,
  wide = false,
  open: controlledOpen,
  onOpenChange,
  onDone,
  onSubmit,
  children,
}: ActionDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const outcomeRef = useRef<HTMLDivElement>(null);

  const open = controlledOpen ?? uncontrolledOpen;

  function updateOpen(next: boolean): void {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  }

  useEffect(() => {
    if (outcome !== undefined) {
      outcomeRef.current?.focus();
    }
  }, [outcome]);

  async function run(form: FormData): Promise<void> {
    setBusy(true);
    setOutcome(undefined);
    let stayBusyUntilReload = false;
    try {
      const reached = await onSubmit(form);
      if (reached !== undefined) {
        setOutcome(reached);
      } else if (onDone !== undefined) {
        onDone();
        updateOpen(false);
      } else {
        // Done: the page reloads, and the action cannot run again meanwhile.
        stayBusyUntilReload = true;
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message.length > 0
          ? error.message
          : "Something went wrong. Please try again.";
      setOutcome({ error: message });
    } finally {
      if (!stayBusyUntilReload) {
        setBusy(false);
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) {
          return;
        }
        // The action was done, with something to read first: the page now shows what it changed.
        if (outcome !== undefined && "notice" in outcome) {
          if (onDone !== undefined) {
            onDone();
            setOutcome(undefined);
            updateOpen(false);
          } else {
            window.location.reload();
          }
          return;
        }
        setOutcome(undefined);
        updateOpen(next);
      }}
    >
      {trigger !== undefined && (
        <DialogTrigger render={<Button variant="outline" size="sm" {...trigger} />} />
      )}
      <DialogContent
        showCloseButton={false}
        className={cn(
          "max-h-[calc(100svh-2rem)] overflow-y-auto",
          wide ? "sm:max-w-xl" : "sm:max-w-md",
        )}
      >
        <form
          aria-busy={busy || undefined}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) {
              void run(new FormData(event.currentTarget));
            }
          }}
        >
          <DialogHeader>
            <DialogTitle className="leading-snug wrap-anywhere">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {outcome !== undefined && "notice" in outcome ? (
            <>
              <div ref={outcomeRef} tabIndex={-1} className="outline-none">
                <p role="status">{outcome.notice}</p>
              </div>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
              </DialogFooter>
            </>
          ) : (
            <>
              {children}
              {outcome !== undefined && (
                <div ref={outcomeRef} tabIndex={-1} className="outline-none">
                  <FieldError>{outcome.error}</FieldError>
                </div>
              )}
              <DialogFooter>
                <DialogClose render={<BusyButton variant="outline" busy={busy} />}>
                  {cancel}
                </DialogClose>
                <BusyButton
                  type="submit"
                  variant={destructive ? "destructive" : "default"}
                  busy={busy}
                >
                  {submit}
                </BusyButton>
              </DialogFooter>
            </>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
