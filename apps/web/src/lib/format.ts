import { formatRelativeTime } from "./time.ts";

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats an ISO timestamp in Batzar's canonical UTC notation: `YYYY-MM-DD HH:MM UTC`. */
export function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${date.getUTCFullYear()}-${padTwo(date.getUTCMonth() + 1)}-${padTwo(date.getUTCDate())} ${padTwo(date.getUTCHours())}:${padTwo(date.getUTCMinutes())} UTC`;
}

/** Formats a count with singular or plural English noun. */
export function pluralWord(count: number, singular: string, plural?: string): string {
  if (count === 1) {
    return `${count} ${singular}`;
  }
  return `${count} ${plural ?? `${singular}s`}`;
}

/** When an invitation expires, in a sentence: `expires in 7 days`, or `expired`. */
export function formatExpiry(iso: string, now: Date): string {
  return new Date(iso).getTime() <= now.getTime()
    ? "expired"
    : `expires ${formatRelativeTime(iso, { now, prefix: "on" })}`;
}

/** Shortens long resource IDs (`agt_01…XXXX`) for inline display while keeping short IDs intact. */
export function compactId(id: string): string {
  if (id.length <= 10) {
    return id;
  }
  return `…${id.slice(-4)}`;
}

/**
 * Strips common Markdown syntax (`**bold**`, `_em_`, `` `code` ``, `[label](url)`, headings,
 * blockquotes, lists, code fences) for clean plain-text message previews.
 */
export function plainTextExcerpt(markdown: string): string {
  return markdown
    .replaceAll(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replaceAll(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replaceAll(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replaceAll(/`([^`]+)`/g, "$1")
    .replaceAll(/\*\*([^*]+)\*\*/g, "$1")
    .replaceAll(/__([^_]+)__/g, "$1")
    .replaceAll(/\*([^*\n]+)\*/g, "$1")
    .replaceAll(/(^|\s)_([^_\n]+)_(?=\s|[.,;:!?]|$)/g, "$1$2")
    .replaceAll(/~~([^~]+)~~/g, "$1")
    .replaceAll(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, "")
    .replaceAll(/\s+/g, " ")
    .trim();
}
