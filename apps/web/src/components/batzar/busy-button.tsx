import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A button that waits while a change runs. It keeps the keyboard's focus meanwhile, so that a
 * refusal does not send the Owner back to the top of the page.
 */
export function BusyButton({
  busy,
  disabled = false,
  className,
  ...props
}: ComponentProps<typeof Button> & { busy: boolean }) {
  return (
    <Button
      {...props}
      aria-busy={busy || undefined}
      // After the others: a dialog's own button passes it a `disabled` of its own.
      disabled={busy || disabled}
      focusableWhenDisabled={busy}
      className={cn("data-disabled:opacity-50", className)}
    />
  );
}
