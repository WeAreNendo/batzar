import type { ReactNode } from "react";

/**
 * What a page shows when it has nothing to list yet: what would be here, and the one step that
 * fills it. An empty page is an invitation to act, not an apology.
 */
export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** The action that fills the page: a button or a link. */
  children?: ReactNode;
}) {
  return (
    <div
      data-slot="empty"
      className="grid w-full max-w-180 min-w-0 justify-items-start gap-3.5 rounded-xl border bg-card px-4 py-4.5 text-card-foreground sm:p-5.5"
    >
      <div className="grid min-w-0 gap-1.5">
        <h2 className="text-base font-semibold wrap-anywhere">{title}</h2>
        {description !== undefined && (
          <p className="max-w-140 text-[0.9375rem]/relaxed text-pretty wrap-anywhere text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {children !== undefined && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
