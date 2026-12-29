import { useState, useSyncExternalStore } from "react";
import { formatAbsoluteTime, formatRelativeTime } from "@/lib/time";
import { cn } from "@/lib/utils";

const listeners = new Set<() => void>();
let intervalId: number | undefined;

function startTicker(): void {
  if (typeof window === "undefined" || intervalId !== undefined) {
    return;
  }
  intervalId = window.setInterval(() => {
    for (const notify of listeners) {
      notify();
    }
  }, 60_000);
}

function stopTickerIfIdle(): void {
  if (listeners.size === 0 && intervalId !== undefined && typeof window !== "undefined") {
    window.clearInterval(intervalId);
    intervalId = undefined;
  }
}

function subscribeMinuteTick(listener: () => void): () => void {
  listeners.add(listener);
  startTicker();
  return () => {
    listeners.delete(listener);
    stopTickerIfIdle();
  };
}

function getClientMinuteMs(): number {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

function getServerSnapshot(): null {
  return null;
}

export interface RelativeTimeProps {
  readonly date: string;
  readonly prefix?: "on";
  readonly now?: Date;
  /** `5 min ago` rather than `5 minutes ago`, where a line has little room. */
  readonly short?: boolean;
  readonly className?: string;
}

/**
 * GitHub-style relative timestamp (`just now`, `5 minutes ago`, `yesterday`, `Dec 7`) with a
 * full localized hover `title` tooltip. Hydrates cleanly to the browser's timezone and refreshes
 * automatically every minute.
 */
export function RelativeTime({ date, prefix, now, short, className }: RelativeTimeProps) {
  const clientMinuteMs = useSyncExternalStore(
    subscribeMinuteTick,
    getClientMinuteMs,
    getServerSnapshot,
  );
  const [ssrNow] = useState<Date>(() => new Date());

  const isDeterministic = now !== undefined;
  const referenceNow = isDeterministic
    ? now
    : clientMinuteMs !== null
      ? new Date(clientMinuteMs)
      : ssrNow;
  const useLocal = !isDeterministic && clientMinuteMs !== null;

  const label = formatRelativeTime(date, { now: referenceNow, prefix, local: useLocal, short });
  const title = formatAbsoluteTime(date);

  return (
    <time
      dateTime={date}
      title={title}
      suppressHydrationWarning
      className={cn("tabular-nums", className)}
    >
      {label}
    </time>
  );
}
