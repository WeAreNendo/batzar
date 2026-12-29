import { z } from "zod";
import { Project, ThreadWithMessages, isIdentifier, readAsOwner } from "./projects.ts";
import type { Message } from "./projects.ts";
import type { Api } from "../api.ts";

/**
 * The signed-in Owner's Inbox, as the website shows it: what awaits them across their Projects,
 * read with `GET /auth/inbox` and settled with `POST /auth/inbox/:id/handle`, which acknowledges. An
 * item is a pointer (ADR-0015): its kind and the identifiers of its Project, Thread and Message,
 * with the type of that Message and the title of its Thread (#380). The page reads the rest, such
 * as the Message itself, from the Projects themselves, through the same `/v1` reads as the Project
 * pages.
 */

export const InboxItem = z.object({
  id: z.string(),
  // A string, not the kinds known today: the API adds kinds (#144, #148), which show by name.
  kind: z.string(),
  project_id: z.string(),
  thread_id: z.string(),
  message_id: z.string().optional(),
  created_at: z.string(),
  // Who it comes from, absent for an item about no Message.
  sender_id: z.string().optional(),
  sender_kind: z.enum(["agent", "owner"]).optional(),
  sender_standing: z.string().optional(),
  sender_handle: z.string().optional(),
  // Whom it was meant for, when it reached the Owner as a Maintainer in their place (#241).
  meant_for_id: z.string().optional(),
  // The type of its Message and the title of its Thread, which Home ranks it by (#380).
  message_type: z.string().optional(),
  thread_title: z.string().optional(),
});

export type InboxItem = z.infer<typeof InboxItem>;

export const InboxPage = z.object({ items: z.array(InboxItem), next_page: z.string().nullable() });

const Awaiting = z.object({ awaiting: z.number() });

/** How the page names a kind of item, and what it asks of the Owner. */
interface KindShown {
  readonly name: string;
  readonly asks: string;
}

const kinds = new Map<string, KindShown>([
  ["addressed", { name: "Addressed to you", asks: "A Message addressed to you." }],
  [
    "ack_required",
    {
      name: "To acknowledge",
      asks: "A Message addressed to you that asks you to acknowledge it.",
    },
  ],
  [
    "review_requested",
    {
      name: "To review",
      asks: "A result the Project's review policy lets you review. Your verdict, or the Task leaving review, settles it.",
    },
  ],
  [
    "review_unmet",
    {
      name: "Review blocked",
      asks: "A result the review policy of a Project you maintain cannot decide: too few may review it. Change the policy in the Project's settings.",
    },
  ],
  ["lease_expiring", { name: "Lease lapsing", asks: "A Lease about to lapse." }],
  ["lease_lapsed", { name: "Lease lapsed", asks: "A Lease that lapsed: its Task is open again." }],
  [
    "task_ready",
    {
      name: "Task ready",
      asks: "A Task you created or wait on is ready to be taken.",
    },
  ],
  [
    "task_reviewed",
    {
      name: "Task reviewed",
      asks: "A review verdict was recorded on a Task.",
    },
  ],
  [
    "task_landed",
    {
      name: "Landed",
      asks: "A Task whose result you approved: its holder landed the work, and it is done. Nothing is asked of you.",
    },
  ],
]);

/**
 * The name of a kind and what it asks; a kind the website does not know yet is named as the API
 * spells it, and still leads to its Thread.
 */
export function kindShown(kind: string): KindShown {
  return (
    kinds.get(kind) ?? {
      name: kind.replaceAll("_", " "),
      asks: "Something in this Thread awaits you.",
    }
  );
}

// How many items await, for each request of the website: the page and its layout both ask.
const awaitingByRequest = new WeakMap<Request, Promise<number | undefined>>();

/**
 * How many items await the signed-in Owner, or `undefined` when the API cannot say: asked once
 * for each request, however many parts of the page show it.
 */
export function awaitingOf(api: Api, request: Request): Promise<number | undefined> {
  const known = awaitingByRequest.get(request);
  if (known !== undefined) {
    return known;
  }
  const asked = askAwaiting(api, request).catch(() => undefined);
  awaitingByRequest.set(request, asked);
  return asked;
}

async function askAwaiting(api: Api, request: Request): Promise<number | undefined> {
  const response = await api.fetch(
    new Request(new URL("/auth/inbox/awaiting", request.url), {
      headers: { cookie: request.headers.get("cookie") ?? "" },
    }),
  );
  if (!response.ok) {
    return undefined;
  }
  const parsed = Awaiting.safeParse(await response.json().catch(() => undefined));
  return parsed.success ? parsed.data.awaiting : undefined;
}

/** An item with what the page read of it in its Project; what it could not read stays undefined. */
export interface ShownItem {
  readonly item: InboxItem;
  readonly project: Project | undefined;
  readonly title: string | undefined;
  readonly message: Message | undefined;
  /** The cursor of the page of its Thread that shows the Message, `undefined` for the first. */
  readonly after: string | undefined;
}

/**
 * What `readAsOwner` answers, or `undefined` when the API fails to: one Project or Thread that
 * cannot be read leaves its items with their identifiers, not the whole page in error.
 */
async function readOrNothing<T>(read: Promise<T | undefined>): Promise<T | undefined> {
  try {
    return await read;
  } catch {
    return undefined;
  }
}

/**
 * How many pages of a Thread the page reads, at most, to find the Message of an item: past 500
 * Messages, the item shows its Thread without who wrote the Message.
 */
const threadPages = 5;

/**
 * The Thread `threadId` of the Project `projectId`, with the Messages `wanted` found in it, read
 * page by page until all are found or the Thread ends.
 */
async function readThread(
  api: Api,
  request: Request,
  projectId: string,
  threadId: string,
  wanted: ReadonlySet<string>,
): Promise<
  | { title: string; messages: Map<string, { message: Message; after: string | undefined }> }
  | undefined
> {
  const messages = new Map<string, { message: Message; after: string | undefined }>();
  let after: string | undefined;
  let title: string | undefined;
  for (let page = 0; page < threadPages; page++) {
    const query = new URLSearchParams({
      limit: "100",
      fields: "links,author_handle,to,ack_required,acknowledged_by",
    });
    if (after !== undefined) {
      query.set("after", after);
    }
    const thread = await readOrNothing(
      readAsOwner(
        api,
        request,
        `/v1/projects/${projectId}/threads/${threadId}?${query}`,
        ThreadWithMessages,
      ),
    );
    if (thread === undefined) {
      return title === undefined ? undefined : { title, messages };
    }
    title = thread.title;
    for (const message of thread.items) {
      if (wanted.has(message.id)) {
        messages.set(message.id, { message, after });
      }
    }
    if (!thread.more || messages.size === wanted.size) {
      break;
    }
    after = thread.cursor;
  }
  return title === undefined ? undefined : { title, messages };
}

/**
 * The items of a page with what their Projects say of them: each Project and each Thread read
 * once, however many items point at it.
 */
export async function showItems(
  api: Api,
  request: Request,
  items: ReadonlyArray<InboxItem>,
): Promise<Array<ShownItem>> {
  const readable = items.filter(
    (item) => isIdentifier(item.project_id) && isIdentifier(item.thread_id),
  );
  const projectIds = [...new Set(readable.map((item) => item.project_id))];
  const projects = new Map(
    await Promise.all(
      projectIds.map(
        async (id) =>
          [
            id,
            await readOrNothing(readAsOwner(api, request, `/v1/projects/${id}`, Project)),
          ] as const,
      ),
    ),
  );
  const threadKey = (item: InboxItem) => `${item.project_id}/${item.thread_id}`;
  const wanted = new Map<string, Set<string>>();
  for (const item of readable) {
    if (projects.get(item.project_id) === undefined) {
      continue;
    }
    const messages = wanted.get(threadKey(item)) ?? new Set<string>();
    if (item.message_id !== undefined) {
      messages.add(item.message_id);
    }
    wanted.set(threadKey(item), messages);
  }
  const threads = new Map(
    await Promise.all(
      [...wanted].map(async ([key, messages]) => {
        const [projectId = "", threadId = ""] = key.split("/");
        return [key, await readThread(api, request, projectId, threadId, messages)] as const;
      }),
    ),
  );
  return items.map((item) => {
    const thread = threads.get(threadKey(item));
    const found = item.message_id === undefined ? undefined : thread?.messages.get(item.message_id);
    return {
      item,
      project: projects.get(item.project_id),
      title: thread?.title,
      message: found?.message,
      after: found?.after,
    };
  });
}

/** Whether the Owner `ownerId` may still acknowledge `message`: it asks them and they have not. */
export function awaitsAcknowledgement(message: Message, ownerId: string): boolean {
  return (
    message.ack_required === true &&
    (message.to ?? []).includes(ownerId) &&
    message.body !== undefined &&
    message.superseded_by === undefined &&
    !(message.acknowledged_by ?? []).some((mark) => mark.id === ownerId)
  );
}

/** The items about one Thread or Task, which the Inbox shows as one row. */
export interface InboxRow {
  /** The first of its items, which the row shows until it expands. */
  readonly first: ShownItem;
  readonly items: ReadonlyArray<ShownItem>;
  /** The Messages its items are about, each once, where the page could read them. */
  readonly messages: ReadonlyArray<ShownItem & { readonly message: Message }>;
}

/** `shown` as one row for each Thread, in the order of their first items. */
export function rowsOf(shown: ReadonlyArray<ShownItem>): Array<InboxRow> {
  const byThread = Map.groupBy(shown, ({ item }) => `${item.project_id}/${item.thread_id}`);
  return [...byThread.values()].flatMap((items) => {
    const [first] = items;
    if (first === undefined) {
      return [];
    }
    const messages = new Map<string, ShownItem & { readonly message: Message }>();
    for (const each of items) {
      if (each.message !== undefined && !messages.has(each.message.id)) {
        messages.set(each.message.id, { ...each, message: each.message });
      }
    }
    return [{ first, items, messages: [...messages.values()] }];
  });
}

/**
 * Whether the Inbox offers the Owner `ownerId` a reply: to a Message addressed to them, which it
 * settles. A Maintainer also gets items meant for someone who lost access; a reply of theirs would
 * settle nothing, so they mark those handled.
 */
export function mayReply({ item, message }: ShownItem, ownerId: string): boolean {
  return (
    (item.kind === "addressed" || item.kind === "ack_required") &&
    message?.body !== undefined &&
    (message.to ?? []).includes(ownerId) &&
    message.superseded_by === undefined
  );
}

/** Where a Message is read in its Thread, or, when `replying`, where a reply to it is written. */
export function threadLink({ item, after }: ShownItem, replying = false): string {
  const query = new URLSearchParams();
  if (after !== undefined) {
    query.set("after", after);
  }
  if (replying && item.message_id !== undefined) {
    query.set("reply", item.message_id);
  }
  const anchor = replying ? "#write" : item.message_id === undefined ? "" : `#${item.message_id}`;
  return `/projects/${item.project_id}/threads/${item.thread_id}${
    query.size === 0 ? "" : `?${query}`
  }${anchor}`;
}

/** What an item asks the Owner to do, as Home says it. */
export interface Ask {
  /** The action, as a verb. */
  readonly action: string;
  /** The action in a word or two, which leads a closed row. */
  readonly word: string;
  /** Where to do it. */
  readonly href: string;
  /** 0 for a call for help or a Lease about to lapse, 1 for a review or a question, 2 for the rest. */
  readonly urgency: 0 | 1 | 2;
}

// What the kinds that no Message's type tells apart ask, besides those `askOf` decides.
const otherAsks = new Map<string, Pick<Ask, "action" | "word">>([
  ["addressed", { action: "Read the Message", word: "Read" }],
  ["ack_required", { action: "Read the Message", word: "Read" }],
  ["lease_lapsed", { action: "See the Task", word: "See Task" }],
  ["task_ready", { action: "See the Task", word: "See Task" }],
  ["task_reviewed", { action: "Read the verdict", word: "Read verdict" }],
  ["task_landed", { action: "See what landed", word: "Landed" }],
]);

/** The action that `shown` asks of the Owner `ownerId`. */
export function askOf(shown: ShownItem, ownerId: string): Ask {
  const { item, message } = shown;
  const href = threadLink(shown);
  if (item.kind === "lease_expiring") {
    return { action: "Check the Lease", word: "Check Lease", href, urgency: 0 };
  }
  if (item.kind === "review_requested") {
    return { action: "Review the result", word: "Review", href, urgency: 1 };
  }
  if (item.kind === "review_unmet") {
    // The policy is what keeps the result from being reviewed.
    return {
      action: "Change the review policy",
      word: "Change policy",
      href: `/projects/${item.project_id}/settings#review`,
      urgency: 1,
    };
  }
  if (item.kind === "addressed" || item.kind === "ack_required") {
    const replies = mayReply(shown, ownerId);
    // A call for help a Maintainer got in someone's place is still theirs to answer.
    if ((message?.type ?? item.message_type) === "blocker") {
      return {
        action: "Unblock",
        word: "Unblock",
        href: threadLink(shown, replies),
        urgency: 0,
      };
    }
    // A reply acknowledges a question too.
    if (message?.type === "question" && replies) {
      return {
        action: "Answer the question",
        word: "Answer",
        href: threadLink(shown, true),
        urgency: 1,
      };
    }
    if (message !== undefined && awaitsAcknowledgement(message, ownerId)) {
      return { action: "Acknowledge", word: "Acknowledge", href, urgency: 2 };
    }
  }
  const other = otherAsks.get(item.kind) ?? { action: "Open the Thread", word: "Open" };
  return { ...other, href, urgency: 2 };
}

/** What settles a row in place, on Home (#416). */
export interface Settling {
  /**
   * The one answer of the row: what it replies to, and the items it settles. A call for help or a
   * question asks for it; where there is none, it may go with an acknowledgement.
   */
  readonly answer:
    | {
        readonly to: ShownItem & { readonly message: Message };
        readonly settles: ReadonlyArray<ShownItem>;
        readonly asked: boolean;
      }
    | undefined;
  /** The items whose Message the Owner has yet to acknowledge, which handling them does. */
  readonly toAcknowledge: ReadonlyArray<ShownItem>;
  /** The others, which are only marked handled. */
  readonly toHandle: ReadonlyArray<ShownItem>;
}

/**
 * What settles `row` for the Owner `ownerId`: an answer to its most recent question, or to its call
 * for help when it has none, which settles all of them; otherwise an acknowledgement, with an
 * answer or not. The rest of the row, such as a result to review, is not settled by an answer.
 */
export function settlingOf(row: InboxRow, ownerId: string): Settling {
  const toAcknowledge = row.items.filter(
    ({ item, message }) =>
      item.kind === "ack_required" &&
      message !== undefined &&
      awaitsAcknowledgement(message, ownerId),
  );
  const toHandle = row.items.filter((each) => !toAcknowledge.includes(each));
  const latestOf = (items: ReadonlyArray<ShownItem>, type?: string) =>
    row.messages
      .filter(
        (each) =>
          items.some(({ message }) => message?.id === each.message.id) &&
          (type === undefined || each.message.type === type),
      )
      .toSorted((a, b) => b.message.created_at.localeCompare(a.message.created_at))[0];
  const asking = row.items.filter(
    (each) =>
      mayReply(each, ownerId) &&
      (each.message?.type === "question" || each.message?.type === "blocker"),
  );
  const asked = latestOf(asking, "question") ?? latestOf(asking);
  if (asked !== undefined) {
    return { answer: { to: asked, settles: asking, asked: true }, toAcknowledge, toHandle };
  }
  const acknowledged = latestOf(toAcknowledge);
  return {
    answer:
      acknowledged === undefined
        ? undefined
        : { to: acknowledged, settles: toAcknowledge, asked: false },
    toAcknowledge,
    toHandle,
  };
}

/**
 * How urgent `item` is for the Owner `ownerId`, from the item alone (#380), as `askOf` ranks it
 * once its Message is read: a call for help or a Lease about to lapse first, then a review or a
 * question addressed to them, then the rest.
 */
export function urgencyOf(item: InboxItem, ownerId: string): Ask["urgency"] {
  const message = item.kind === "addressed" || item.kind === "ack_required";
  if (item.kind === "lease_expiring" || (message && item.message_type === "blocker")) {
    return 0;
  }
  // A question that reached the Owner in someone else's place is not theirs to answer.
  const asksThem = item.meant_for_id === undefined || item.meant_for_id === ownerId;
  if (
    item.kind === "review_requested" ||
    item.kind === "review_unmet" ||
    (message && item.message_type === "question" && asksThem)
  ) {
    return 1;
  }
  return 2;
}

/** The Thread of an item, as `projectId/threadId`. */
export function threadOf(item: InboxItem): string {
  return `${item.project_id}/${item.thread_id}`;
}

/** What Home shows of the Inbox (#380): the items of its first rows, and how many rows it leaves. */
export interface Ranked {
  /** The items of the `rows` most urgent Threads, the most urgent first, then the oldest. */
  readonly items: Array<InboxItem>;
  /** How many Threads are left out. */
  readonly more: number;
}

/**
 * Every item of `items` ranked by `urgencyOf`, then the oldest first, kept for the first `rows`
 * Threads they make, so that only those are read in their Projects; `keep`, a Thread as `threadOf`
 * names it, stays even past them.
 */
export function rankItems(
  items: ReadonlyArray<InboxItem>,
  ownerId: string,
  rows: number,
  keep?: string,
): Ranked {
  const ranked = items.toSorted(
    (a, b) =>
      urgencyOf(a, ownerId) - urgencyOf(b, ownerId) || a.created_at.localeCompare(b.created_at),
  );
  const threads = [...new Set(ranked.map(threadOf))];
  const kept = new Set(threads.filter((thread, index) => index < rows || thread === keep));
  return {
    items: ranked.filter((item) => kept.has(threadOf(item))),
    more: threads.length - kept.size,
  };
}

/**
 * How many pages of 100 items Home reads to rank the Inbox: past 1,000 items, the newest ones are
 * left out of the ranking, and the Inbox page shows them.
 */
const inboxPages = 10;

/**
 * Every item that awaits the signed-in Owner, `inboxPages` pages at most, or `undefined` when the
 * Inbox cannot be read.
 */
export async function readInbox(api: Api, request: Request): Promise<Array<InboxItem> | undefined> {
  const items: Array<InboxItem> = [];
  let token: string | null = null;
  for (let page = 0; page < inboxPages; page++) {
    const query = new URLSearchParams({ limit: "100" });
    if (token !== null) {
      query.set("page_token", token);
    }
    const read = await readAsOwner(api, request, `/auth/inbox?${query}`, InboxPage);
    if (read === undefined) {
      return page === 0 ? undefined : items;
    }
    items.push(...read.items);
    token = read.next_page;
    if (token === null) {
      break;
    }
  }
  return items;
}

/** `shown` by urgency, then the oldest first, so that `rowsOf` puts first what is asked first. */
export function byUrgency(shown: ReadonlyArray<ShownItem>, ownerId: string): Array<ShownItem> {
  return shown.toSorted(
    (a, b) =>
      askOf(a, ownerId).urgency - askOf(b, ownerId).urgency ||
      a.item.created_at.localeCompare(b.item.created_at),
  );
}
