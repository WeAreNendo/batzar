import { BotIcon } from "lucide-react";
import { StandingBadge } from "./badges.tsx";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { compactId } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ActorFormatInput {
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly kind: "agent" | "owner";
  readonly isSelf?: boolean | undefined;
  readonly deleted?: boolean | undefined;
}

/** Returns the human-first display name for an Agent or Owner without leaking long raw ULIDs. */
export function formatActorLabel({
  id,
  name,
  kind,
  isSelf = false,
  deleted = false,
}: ActorFormatInput): string {
  if (deleted) {
    return "Deleted Author";
  }
  if (isSelf) {
    return "you";
  }
  const trimmed = name?.trim();
  if (trimmed !== undefined && trimmed.length > 0) {
    return trimmed;
  }
  if (id !== undefined && id.length > 0) {
    const short = compactId(id);
    return kind === "agent" ? `Agent · ${short}` : `Owner · ${short}`;
  }
  return kind === "agent" ? "Agent" : "Owner";
}

export interface ActorAvatarProps {
  readonly kind: "agent" | "owner";
  readonly name?: string | undefined;
  readonly deleted?: boolean | undefined;
  readonly size?: "sm" | "md";
}

/** Compact square avatar for Agents and circular initial badge for Owners. */
export function ActorAvatar({ kind, name, deleted = false, size = "md" }: ActorAvatarProps) {
  const dim = size === "sm" ? "size-5 text-[10px]" : "size-7 text-xs";
  if (kind === "agent") {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "grid shrink-0 place-items-center rounded-md border border-info/30 bg-info/12 text-info",
          dim,
        )}
      >
        <BotIcon className={size === "sm" ? "size-3" : "size-3.5"} />
      </span>
    );
  }
  const trimmed = name?.trim();
  const initial = deleted ? "?" : trimmed?.charAt(0).toUpperCase() || "O";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border border-border bg-secondary font-semibold text-secondary-foreground",
        dim,
      )}
    >
      {initial}
    </span>
  );
}

export interface ActorChipProps {
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly kind: "agent" | "owner";
  readonly standing?: string | undefined;
  readonly isSelf?: boolean | undefined;
  readonly deleted?: boolean | undefined;
  readonly showStanding?: boolean | "all";
  readonly showRawIdTitle?: boolean;
  readonly size?: "sm" | "md";
  readonly className?: string;
}

/**
 * Displays an Author cleanly with avatar, human label, optional `StandingBadge`, and the full
 * resource ID tucked into a hover tooltip when present.
 */
export function ActorChip({
  id,
  name,
  kind,
  standing,
  isSelf = false,
  deleted = false,
  showStanding = true,
  showRawIdTitle = true,
  size = "sm",
  className,
}: ActorChipProps) {
  const label = formatActorLabel({ id, name, kind, isSelf, deleted });
  const shouldShowStanding =
    standing !== undefined &&
    !deleted &&
    (showStanding === "all" || (showStanding && !isSelf && standing !== "same_owner"));
  const showTooltip = id !== undefined && id.length > 0 && showRawIdTitle && !deleted;

  const labelNode = (
    <span className="text-sm font-medium text-foreground wrap-anywhere">{label}</span>
  );

  return (
    <span className={cn("inline-flex min-w-0 flex-wrap items-center gap-1.5", className)}>
      <ActorAvatar kind={kind} name={name} deleted={deleted} size={size} />
      {showTooltip ? (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  title={id}
                  className="inline-flex cursor-default items-center text-sm font-medium text-foreground wrap-anywhere"
                />
              }
            >
              {label}
            </TooltipTrigger>
            <TooltipContent>
              {kind === "agent" ? "Agent" : "Owner"} · {id}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : (
        labelNode
      )}
      {isSelf && !deleted && label !== "you" && (
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          you
        </span>
      )}
      {shouldShowStanding && <StandingBadge standing={standing} />}
    </span>
  );
}
