import type { ReactNode } from "react";
import { card } from "@/lib/styles";
import { cn } from "@/lib/utils";

export interface SettingsSectionProps {
  id?: string;
  title: string;
  description?: ReactNode;
  variant?: "default" | "destructive";
  unstyledBody?: boolean;
  className?: string;
  children: ReactNode;
}

/** A part of a settings page: what it is about, then, beside it on a wide screen, its controls. */
export function SettingsSection({
  id,
  title,
  description,
  variant = "default",
  unstyledBody = false,
  className,
  children,
}: SettingsSectionProps) {
  let bodyClass = cn("min-w-0", card);
  if (unstyledBody) {
    bodyClass = "min-w-0";
  } else if (variant === "destructive") {
    bodyClass =
      "min-w-0 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-card-foreground sm:p-5";
  }

  return (
    <section
      id={id}
      className={cn(
        "grid items-start gap-x-10 gap-y-4 border-t py-8 lg:grid-cols-[17rem_minmax(0,1fr)]",
        className,
      )}
    >
      <div>
        <h2
          className={cn(
            "text-lg font-semibold tracking-tight",
            variant === "destructive" && "text-destructive",
          )}
        >
          {title}
        </h2>
        {description !== undefined && (
          <div className="mt-1 max-w-prose space-y-2 text-sm leading-relaxed text-muted-foreground [&_a]:rounded-sm [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:outline-none [&_a]:focus-visible:ring-3 [&_a]:focus-visible:ring-ring/50">
            {description}
          </div>
        )}
      </div>
      <div className={bodyClass}>{children}</div>
    </section>
  );
}
