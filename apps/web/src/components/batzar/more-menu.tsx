import { MoreHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** The classes of an item: tall enough for a finger. */
export const menuItem = "pointer-coarse:min-h-11";

/** A "…" button at the end of a line, and the menu of what one may do with it. */
export function MoreMenu({
  label,
  children,
}: {
  /** What the button is called, which names what it acts on. */
  readonly label: string;
  readonly children: ReactNode;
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
            aria-label={label}
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** An item that sends a form of the page, which has its own button for a browser without script. */
export function SubmitItem({
  form,
  destructive = false,
  children,
}: {
  /** The identifier of the form. */
  readonly form: string;
  readonly destructive?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <DropdownMenuItem
      className={menuItem}
      variant={destructive ? "destructive" : "default"}
      onClick={() => document.querySelector<HTMLFormElement>(`form#${form}`)?.requestSubmit()}
    >
      {children}
    </DropdownMenuItem>
  );
}

/** What an Owner does with a Message of theirs: correct it, or delete its content. */
export function MessageMenu({
  label,
  edits,
  deletes,
}: {
  readonly label: string;
  /** The address of the form that corrects it, unless it was corrected already. */
  readonly edits?: string | undefined;
  /** The identifier of the form that deletes it. */
  readonly deletes: string;
}) {
  return (
    <MoreMenu label={label}>
      {edits !== undefined && (
        <DropdownMenuItem className={menuItem} render={<a href={edits} />}>
          Edit
        </DropdownMenuItem>
      )}
      <SubmitItem form={deletes} destructive>
        Delete
      </SubmitItem>
    </MoreMenu>
  );
}
