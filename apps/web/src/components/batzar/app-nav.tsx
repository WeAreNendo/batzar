import {
  BotIcon,
  ChevronsUpDownIcon,
  FolderKanbanIcon,
  HouseIcon,
  InboxIcon,
  ListChecksIcon,
  LogOutIcon,
  MenuIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";
import type { ComponentType } from "react";
import { signOut } from "../../auth/client.ts";
import { Wordmark } from "./wordmark.tsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useStillPending } from "@/lib/answered-invitations";
import { cn } from "@/lib/utils";

/**
 * The navigation of the app shell (ADR-0031, direction A): the Owner's pages, the count of items
 * awaiting them in their Inbox, and the menu of their account. The layout renders it in the sidebar
 * without JavaScript, that menu aside and except where the Owner answers invitations, which its
 * count follows; on a phone, where the sidebar folds, `MobileNav` opens the same list in a sheet.
 */

interface Destination {
  readonly href: string;
  readonly label: string;
  readonly Icon: ComponentType<{ className?: string }>;
  /** The paths under which the page is the current one, besides `href` itself. */
  readonly under: ReadonlyArray<string>;
}

const destinations: ReadonlyArray<Destination> = [
  { href: "/home", label: "Home", Icon: HouseIcon, under: [] },
  { href: "/inbox", label: "Inbox", Icon: InboxIcon, under: ["/inbox"] },
  { href: "/projects", label: "Projects", Icon: FolderKanbanIcon, under: ["/projects"] },
  { href: "/agents", label: "Agents", Icon: BotIcon, under: ["/agents", "/claim"] },
  { href: "/workspaces", label: "Workspaces", Icon: UsersIcon, under: ["/workspaces"] },
];

/** The Operators' pages (ADR-0033), which the navigation lists for an Operator only. */
const operatorDestinations: ReadonlyArray<Destination> = [
  { href: "/operator/waitlist", label: "Waitlist", Icon: ListChecksIcon, under: ["/operator"] },
];

/** Whether the page at `path` belongs to the destination of `href` and the paths `under` it. */
export function isCurrent(path: string, href: string, under: ReadonlyArray<string> = []): boolean {
  return [href, ...under].some((root) => path === root || path.startsWith(`${root}/`));
}

/** What the navigation shows of the signed-in Owner; `undefined` where the API could not say. */
export interface NavProps {
  /** The path of the page shown, which the navigation marks as current. */
  readonly path: string;
  /** How many items await the Owner in their Inbox. */
  readonly awaiting: number | undefined;
  /** How many pending Workspace invitations await the Owner. */
  readonly pendingInvitations?: number | undefined;
  /** Whether the Owner is an Operator, who also gets the Operators' pages. */
  readonly operator: boolean;
  readonly owner: { readonly name: string; readonly email: string } | undefined;
}

const itemClass =
  "flex min-h-11 md:min-h-9 items-center gap-2.5 rounded-md px-2 text-sm text-sidebar-foreground/80 outline-none transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 aria-[current=page]:bg-card aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-2xs aria-[current=page]:ring-1 aria-[current=page]:ring-sidebar-border";

/** The Owner's pages, the current one marked, with the Inbox's count, then an Operator's pages. */
export function NavList({ path, awaiting, pendingInvitations, operator }: Omit<NavProps, "owner">) {
  const invitations = useStillPending(pendingInvitations ?? 0);
  return (
    <nav aria-label="Main">
      <ul className="grid gap-0.5">
        {destinations.map(({ href, label, Icon, under }) => (
          <li key={href}>
            <a
              href={href}
              className={itemClass}
              aria-current={isCurrent(path, href, under) ? "page" : undefined}
            >
              <Icon className="size-4 shrink-0" />
              {label}
              {href === "/inbox" && awaiting !== undefined && awaiting > 0 && (
                <Badge variant="info" className="awaiting ml-auto shrink-0 tabular-nums">
                  {awaiting}
                  <span className="sr-only"> waiting</span>
                </Badge>
              )}
              {href === "/workspaces" && invitations > 0 && (
                <Badge variant="secondary" className="ml-auto shrink-0 tabular-nums">
                  {invitations}
                  <span className="sr-only"> pending invitations</span>
                </Badge>
              )}
            </a>
          </li>
        ))}
      </ul>
      {operator && (
        <div className="mt-4 border-t border-sidebar-border pt-3">
          <p className="mb-1.5 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            Operator
          </p>
          <ul className="grid gap-0.5">
            {operatorDestinations.map(({ href, label, Icon, under }) => (
              <li key={href}>
                <a
                  href={href}
                  className={itemClass}
                  aria-current={isCurrent(path, href, under) ? "page" : undefined}
                >
                  <Icon className="size-4 shrink-0" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  );
}

/**
 * The Owner's account, with their name and address: a menu that leads to the account's page and
 * signs out of this browser. A sign-out that failed is said in the menu, which stays open.
 */
export function AccountMenu({ path, owner }: Pick<NavProps, "path" | "owner">) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const initial = owner?.name.trim().charAt(0).toUpperCase() || "?";

  async function leave(): Promise<void> {
    setBusy(true);
    setFailure(undefined);
    const message = await signOut();
    // Once signed out, the menu waits for the sign-in page to load.
    if (message !== undefined) {
      setFailure(message);
      setBusy(false);
    }
  }

  return (
    <DropdownMenu onOpenChange={(open) => open && setFailure(undefined)}>
      <DropdownMenuTrigger
        aria-current={isCurrent(path, "/account") ? "page" : undefined}
        className={cn(
          itemClass,
          "min-h-11 min-w-0 flex-1 py-1 text-left data-popup-open:bg-sidebar-accent",
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-md bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground"
        >
          {initial}
        </span>
        <span className="grid min-w-0 leading-tight">
          <span className="truncate text-sidebar-foreground">{owner?.name || "Your account"}</span>
          {owner !== undefined && <span className="truncate text-xs">{owner.email}</span>}
        </span>
        <ChevronsUpDownIcon className="ml-auto size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-52">
        <DropdownMenuItem render={<a href="/account" />}>
          <UserIcon />
          Your account
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem closeOnClick={false} disabled={busy} onClick={() => void leave()}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
        {failure !== undefined && (
          <p role="alert" className="max-w-60 px-1.5 py-1 text-xs text-destructive">
            {failure}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The menu of a phone, where the sidebar folds: the same navigation, in a sheet from the left. */
export function MobileNav({ path, awaiting, pendingInvitations, operator, owner }: NavProps) {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={
              awaiting !== undefined && awaiting > 0
                ? `Open the menu, ${awaiting} waiting in your Inbox`
                : "Open the menu"
            }
          />
        }
      >
        <MenuIcon />
        {awaiting !== undefined && awaiting > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 size-2 rounded-full bg-info ring-2 ring-background"
          />
        )}
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-72 gap-0 overflow-y-auto bg-sidebar p-3 text-sidebar-foreground"
      >
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <div className="flex h-10 items-center px-2">
          <Wordmark href="/home" />
        </div>
        <div className="mt-4">
          <NavList
            path={path}
            awaiting={awaiting}
            pendingInvitations={pendingInvitations}
            operator={operator}
          />
        </div>
        <div className="mt-auto flex border-t border-sidebar-border pt-3">
          <AccountMenu path={path} owner={owner} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
