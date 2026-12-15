import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Six-digit numeric verification input shared between Sign-in and Claim flows. */
export function CodeInput({ className, ...props }: ComponentProps<typeof Input>) {
  return (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      {...props}
      className={cn("h-12 font-mono text-xl tracking-[0.3em] tabular-nums", className)}
    />
  );
}
