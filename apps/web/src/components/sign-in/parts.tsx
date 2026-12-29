import { Loader2Icon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import type { Check, Turnstile } from "../../hooks/use-turnstile.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What the sign-in and Waitlist islands share. */

/**
 * A button of these pages: tall enough for a finger, and turning while its own request runs. It
 * keeps the keyboard's focus while disabled, so that nobody is thrown back to the top of the page.
 */
export function Action({
  working = false,
  icon,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "size"> & { working?: boolean; icon?: ReactNode }) {
  return (
    <Button
      focusableWhenDisabled
      aria-busy={working || undefined}
      className={cn(
        "h-11 w-full gap-3 px-4 data-disabled:cursor-default data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {working ? <Loader2Icon className="animate-spin motion-reduce:animate-none" /> : icon}
      {children}
    </Button>
  );
}

/** A refusal, announced as it appears. */
export function Refusal({ children }: { children: string | undefined }) {
  return children === undefined ? null : (
    <p
      role="alert"
      className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-pretty"
    >
      {children}
    </p>
  );
}

/** What the check that a person is asking has to say, if anything. */
function checkSays(check: Check, waitsFor: string, waiting: boolean): string | undefined {
  switch (check) {
    case "passed":
      return undefined;
    case "checking":
      return waiting
        ? `Checking this browser first: ${waitsFor} waits for it, and goes on by itself.`
        : undefined;
    case "interactive":
      return `Confirm below that you are a person. Only ${waitsFor} waits for it.`;
    default:
      return `The check that you are a person did not pass. Only ${waitsFor} needs it.`;
  }
}

/**
 * The check that a person is asking, silent unless there is something to do or to know: Turnstile
 * wants an interaction, the check did not pass, or what was asked for is `waiting` for it.
 * `waitsFor` names the one thing that needs it. Where that is not on screen, `shown` is false: the
 * place where Turnstile shows itself stays in the page, unseen, so that the check goes on.
 */
export function TurnstileLine({
  turnstile,
  waitsFor,
  waiting,
  shown = true,
}: {
  turnstile: Turnstile;
  waitsFor: string;
  waiting: boolean;
  shown?: boolean;
}) {
  const { check, container } = turnstile;
  return (
    <div className={cn(!shown && "invisible h-0 overflow-hidden")}>
      <p
        role="status"
        className="text-center text-xs text-pretty text-muted-foreground not-empty:mt-5"
      >
        {shown && checkSays(check, waitsFor, waiting)}
      </p>
      <div
        ref={container}
        data-turnstile
        className={cn("flex justify-center", check === "interactive" && "mt-3")}
      />
    </div>
  );
}
