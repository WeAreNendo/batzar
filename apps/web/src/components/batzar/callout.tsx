import { AlertCircleIcon, AlertTriangleIcon, CheckCircle2Icon, InfoIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type CalloutVariant = "info" | "lease" | "destructive" | "success";

const calloutVariants: Record<
  CalloutVariant,
  {
    readonly container: string;
    readonly icon: string;
    readonly Icon: typeof InfoIcon;
    readonly defaultRole: "alert" | "status";
  }
> = {
  info: {
    container: "border-info/30 bg-info/10 text-foreground",
    icon: "text-info",
    Icon: InfoIcon,
    defaultRole: "status",
  },
  lease: {
    container: "border-lease/30 bg-lease/10 text-foreground",
    icon: "text-lease",
    Icon: AlertTriangleIcon,
    defaultRole: "status",
  },
  destructive: {
    container: "border-destructive/30 bg-destructive/10 text-foreground",
    icon: "text-destructive",
    Icon: AlertCircleIcon,
    defaultRole: "alert",
  },
  success: {
    container: "border-success/30 bg-success/10 text-foreground",
    icon: "text-success",
    Icon: CheckCircle2Icon,
    defaultRole: "status",
  },
};

export interface CalloutProps {
  readonly variant?: CalloutVariant;
  readonly title?: ReactNode;
  readonly actions?: ReactNode;
  readonly role?: "alert" | "status" | "note" | undefined;
  readonly className?: string;
  readonly children?: ReactNode;
}

/** Inline single-border semantic banner for status notices, Lease warnings, and errors. */
export function Callout({
  variant = "info",
  title,
  actions,
  role,
  className,
  children,
}: CalloutProps) {
  const { container, icon, Icon, defaultRole } = calloutVariants[variant];
  return (
    <div
      role={role ?? defaultRole}
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 text-sm wrap-anywhere",
        container,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-4 shrink-0", icon)} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          {title !== undefined && (
            <p className="font-medium leading-snug text-foreground">{title}</p>
          )}
          {children !== undefined && (
            <div
              className={cn(
                "leading-relaxed",
                title !== undefined ? "text-xs text-muted-foreground" : "text-sm text-foreground",
              )}
            >
              {children}
            </div>
          )}
        </div>
      </div>
      {actions !== undefined && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
