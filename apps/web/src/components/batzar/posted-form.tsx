import type { ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { card } from "@/lib/styles";
import { cn } from "@/lib/utils";

/** A form that posts to the page that shows it, which sends the write with the Owner's cookie. */
export function PostedForm({
  intent,
  idempotencyKey,
  children,
}: {
  readonly intent: string;
  /** The idempotency key the form sends, the same each time it is sent. */
  readonly idempotencyKey: string;
  readonly children: ReactNode;
}) {
  return (
    <form method="post" className={card}>
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      {children}
    </form>
  );
}

/** The end of a form on a page of its own: the button that sends it, and the way back. */
export function FormActions({
  submit,
  cancels,
}: {
  readonly submit: string;
  /** Where to go rather than send it. */
  readonly cancels: string;
}) {
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      <Button type="submit" className="pointer-coarse:min-h-11">
        {submit}
      </Button>
      <a
        href={cancels}
        className={cn(buttonVariants({ variant: "ghost" }), "pointer-coarse:min-h-11")}
      >
        Cancel
      </a>
    </div>
  );
}
