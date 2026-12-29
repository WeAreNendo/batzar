import { z } from "zod";
import type { Api } from "../api.ts";
import { ApiFailure } from "./failure.ts";

/**
 * The Waitlist as an Operator reads it on the website (ADR-0033), from the API's
 * `GET /auth/operator/waitlist`, newest first, and as its page shows it.
 */

export const WaitlistEntry = z.object({
  id: z.string(),
  email: z.string(),
  note: z.string().nullable(),
  // A string, not the ways known today: one the website does not know yet shows by its name.
  joined_by: z.string(),
  joined_at: z.string(),
  admitted: z.boolean(),
  admitted_at: z.string().nullable(),
  email_sent: z.boolean(),
  email_sent_at: z.string().nullable(),
  verified: z.boolean().optional(),
});

export type WaitlistEntry = z.infer<typeof WaitlistEntry>;

export const WaitlistPage = z.object({
  entries: z.array(WaitlistEntry),
  next_cursor: z.string().nullable(),
  /** How many addresses wait in all, not only on the page. */
  waiting_count: z.number(),
  invitation_emails_left: z.number(),
});

export type WaitlistPage = z.infer<typeof WaitlistPage>;

const ways = new Map([
  ["form", "Form"],
  ["code", "Emailed code"],
  ["github", "GitHub"],
  ["google", "Google"],
]);

/** How an entry joined, as the page names it. */
export function joinedByName(joinedBy: string): string {
  return ways.get(joinedBy) ?? joinedBy;
}

/** The part of the Waitlist a page lists: the addresses that wait, or those admitted. */
export type WaitlistTab = "waiting" | "admitted";

/** The tab a page's address names: the addresses that wait for anything else. */
export function tabOf(search: URLSearchParams): WaitlistTab {
  return search.get("tab") === "admitted" ? "admitted" : "waiting";
}

/** The address of a tab of the page, from its newest entries or from those after `cursor`. */
export function waitlistAddress(tab: WaitlistTab, cursor?: string): string {
  const query = new URLSearchParams();
  if (tab === "admitted") {
    query.set("tab", tab);
  }
  if (cursor !== undefined) {
    query.set("cursor", cursor);
  }
  return `/operator/waitlist${query.size === 0 ? "" : `?${query}`}`;
}

/** The cursor a page's address carries, or `undefined`, the newest entries, for anything else. */
export function cursorOf(search: URLSearchParams): string | undefined {
  const cursor = search.get("cursor");
  return cursor !== null && /^wle_[0-9A-Z]{26}$/.test(cursor) ? cursor : undefined;
}

/** The API's path of the page of `tab` that starts after `cursor`. */
export function waitlistPath(tab: WaitlistTab, cursor: string | undefined): string {
  return `/auth/operator/waitlist?state=${tab}${cursor === undefined ? "" : `&cursor=${cursor}`}`;
}

/**
 * A page of the Waitlist, asked of the API with the Owner's cookies, or `undefined` when the API
 * says they are no Operator.
 */
export async function readWaitlist(
  api: Api,
  request: Request,
  tab: WaitlistTab,
  cursor: string | undefined,
): Promise<WaitlistPage | undefined> {
  const response = await api.fetch(
    new Request(new URL(waitlistPath(tab, cursor), request.url), {
      headers: { cookie: request.headers.get("cookie") ?? "" },
    }),
  );
  if (response.status === 403) {
    return undefined;
  }
  if (!response.ok) {
    throw new ApiFailure(response, "GET /auth/operator/waitlist");
  }
  return WaitlistPage.parse(await response.json());
}
