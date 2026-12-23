"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A table. `stacked` turns each row into a card below 640 px (`.stacked-table` in
 * src/styles/global.css): the first cell as its title, the others as lines labelled by their
 * `label`, the cell marked `actions` at the bottom. The markup stays a table, its header hidden
 * only from sight, so that it reads as one on wide screens.
 */
function Table({
  className,
  stacked = false,
  ...props
}: ComponentProps<"table"> & { stacked?: boolean }) {
  return (
    <div
      data-slot="table-container"
      data-stacked={stacked ? "" : undefined}
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", stacked && "stacked-table", className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn("[&_tr]:border-b", className)} {...props} />;
}

function TableBody({ className, ...props }: ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({
  className,
  label,
  actions = false,
  ...props
}: ComponentProps<"td"> & {
  /** What the cell is, shown before it when its stacked table is a card. */
  label?: string;
  /** Whether it holds the row's actions, at the bottom of the card. */
  actions?: boolean;
}) {
  return (
    <td
      data-slot="table-cell"
      data-label={label}
      data-actions={actions ? "" : undefined}
      className={cn("p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0", className)}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
