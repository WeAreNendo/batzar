export interface RelativeTimeOptions {
  readonly now?: Date;
  readonly prefix?: "on";
  readonly local?: boolean;
  /** `5 min ago` rather than `5 minutes ago`, where a line has little room. */
  readonly short?: boolean;
}

export interface AbsoluteTimeOptions {
  readonly local?: boolean;
}

function formatCalendarDate(target: Date, now: Date, local: boolean): string {
  const sameYear = local
    ? target.getFullYear() === now.getFullYear()
    : target.getUTCFullYear() === now.getUTCFullYear();
  const timeZone = local ? undefined : "UTC";
  if (sameYear) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone,
    }).format(target);
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(target);
}

/**
 * Formats an ISO timestamp in GitHub-style human-friendly relative phrasing (`just now`,
 * `5 minutes ago`, `2 hours ago`, `yesterday`, `Dec 7`, `Dec 7, 2025`, `in 12 minutes`).
 * When `prefix: "on"` is passed, prepends `"on "` exclusively for calendar dates (>= 30 days).
 */
export function formatRelativeTime(iso: string, options?: RelativeTimeOptions): string {
  const said = relativeTime(iso, options);
  return options?.short === true ? said.replace(/ minutes?\b/, " min") : said;
}

function relativeTime(iso: string, options?: RelativeTimeOptions): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return iso;
  }
  const now = options?.now ?? new Date();
  const local = options?.local === true;
  const diffSeconds = Math.round((target.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSeconds);

  if (diffSeconds <= 0) {
    if (abs < 45) {
      return "just now";
    }
    if (abs < 90) {
      return "1 minute ago";
    }
    if (abs < 2700) {
      return `${String(Math.round(abs / 60))} minutes ago`;
    }
    if (abs < 5400) {
      return "1 hour ago";
    }
    if (abs < 79_200) {
      return `${String(Math.round(abs / 3600))} hours ago`;
    }
    if (abs < 129_600) {
      return "yesterday";
    }
    if (abs < 2_592_000) {
      return `${String(Math.round(abs / 86_400))} days ago`;
    }
    const calendar = formatCalendarDate(target, now, local);
    return options?.prefix === "on" ? `on ${calendar}` : calendar;
  }

  if (abs < 45) {
    return "in a few seconds";
  }
  if (abs < 90) {
    return "in 1 minute";
  }
  if (abs < 2700) {
    return `in ${String(Math.round(abs / 60))} minutes`;
  }
  if (abs < 5400) {
    return "in 1 hour";
  }
  if (abs < 79_200) {
    return `in ${String(Math.round(abs / 3600))} hours`;
  }
  if (abs < 129_600) {
    return "tomorrow";
  }
  if (abs < 2_592_000) {
    return `in ${String(Math.round(abs / 86_400))} days`;
  }
  const calendar = formatCalendarDate(target, now, local);
  return options?.prefix === "on" ? `on ${calendar}` : calendar;
}

/**
 * Formats an ISO timestamp as a crisp readable full timestamp for hover `title` attributes
 * (localized in the browser when `local: true`, or UTC on the server).
 */
export function formatAbsoluteTime(iso: string, options?: AbsoluteTimeOptions): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return iso;
  }
  if (options?.local === true) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(target);
  }
  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(target);
  return `${formatted} UTC`;
}

/**
 * Upgrades all `<time data-relative-time>` nodes under `root` to localized text and hover tooltips
 * and refreshes every minute. Returns a cleanup callback to stop the timer.
 */
export function hydrateRelativeTimes(
  root: Pick<ParentNode, "querySelectorAll"> = document,
): () => void {
  const update = () => {
    const now = new Date();
    const elements = root.querySelectorAll<HTMLTimeElement>("time[data-relative-time]");
    for (const el of elements) {
      const iso = el.getAttribute("datetime");
      if (iso === null || Number.isNaN(new Date(iso).getTime())) {
        continue;
      }
      const prefix = el.dataset.prefix === "on" ? "on" : undefined;
      el.textContent = formatRelativeTime(iso, {
        now,
        prefix,
        local: true,
        short: el.dataset.short !== undefined,
      });
      el.title = formatAbsoluteTime(iso);
    }
  };
  update();
  const interval = window.setInterval(update, 60_000);
  return () => window.clearInterval(interval);
}
