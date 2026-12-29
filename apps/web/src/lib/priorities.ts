/** The priorities of a Task, the most urgent first (ADR-0023). */
export const priorities = ["urgent", "high", "normal", "low"] as const;

/** A priority as a page shows it: "High". */
export function priorityName(priority: string): string {
  return `${priority.charAt(0).toUpperCase()}${priority.slice(1)}`;
}
