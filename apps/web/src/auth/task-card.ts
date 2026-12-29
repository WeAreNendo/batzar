import type { Api } from "../api.ts";
import { InboxPage, showItems, threadLink } from "./inbox.ts";
import type { InboxItem } from "./inbox.ts";
import { Task, ThreadWithMessages, readAsOwner } from "./projects.ts";
import type { Message, Project } from "./projects.ts";
import { messageTitle } from "../lib/message-markdown.ts";

/**
 * The facts that the page of a Task says once each, in its card (issue #423): where the Task stands,
 * what it waits on, and its Links.
 */

/** Where a Task stands, in words. Only what awaits the reader, or a call for help, has a tone. */
export interface Place {
  readonly word: string;
  readonly tone?: "awaits" | "blocked";
}

export function placeOf(task: Task, awaitsReader: boolean): Place {
  if (task.call_for_help !== undefined) {
    return { word: "Blocked, asks for help", tone: "blocked" };
  }
  switch (task.state) {
    case "in_review":
      return awaitsReader ? { word: "Awaits your review", tone: "awaits" } : { word: "In review" };
    case "in_progress":
      return { word: "In progress" };
    case "open":
      return { word: task.ready ? "Ready" : "Waiting" };
    case "done":
      return { word: "Done" };
    case "cancelled":
      return { word: "Cancelled" };
  }
}

/**
 * Whether the Owner `ownerId` may review `result`, as the API decides it from the review policy: a
 * reviewer the policy names, and independent enough of its Author. With the policy off, which a Task
 * already in review may meet, anyone but its Author.
 */
export function mayReview(
  project: Pick<Project, "review" | "maintainers">,
  result: Message,
  ownerId: string,
): boolean {
  const { reviewers, designated, independence } = project.review;
  if (result.author_id === ownerId) {
    return false;
  }
  if (reviewers === "off") {
    return true;
  }
  if (independence === "owner" && result.author_standing === "same_owner") {
    return false;
  }
  if (reviewers === "designated") {
    return designated.includes(ownerId);
  }
  return reviewers === "maintainers" ? project.maintainers.includes(ownerId) : true;
}

type Links = NonNullable<Message["links"]>;

/** The Links of `messages`, oldest first: each address once, under the last title it was given. */
export function linksOnce(messages: ReadonlyArray<Message>): Links {
  const byAddress = new Map<string, Links[number]>();
  for (const message of messages) {
    if (message.superseded_by !== undefined || message.body === undefined) {
      continue;
    }
    for (const link of message.links ?? []) {
      const known = byAddress.get(link.url);
      byAddress.set(link.url, { ...link, title: link.title ?? known?.title });
    }
  }
  return [...byAddress.values()];
}

/**
 * The last Message of `type` written in a Thread, wherever it is in it. Ordered by when each was
 * written: a deletion moves a Message to the Thread's end.
 */
export async function lastOfType(
  api: Api,
  request: Request,
  thread: { readonly projectId: string; readonly threadId: string },
  type: "result" | "review",
): Promise<Message | undefined> {
  const query = new URLSearchParams({
    type,
    order: "latest_first",
    limit: "100",
    fields: "links,author_handle,to,ack_required,acknowledged_by",
  });
  const read = await readAsOwner(
    api,
    request,
    `/v1/projects/${thread.projectId}/threads/${thread.threadId}?${query}`,
    ThreadWithMessages,
  );
  return read?.items.toSorted((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).at(-1);
}

/** The Message that a Task's page calls its request: the description its Author opened it with. */
export function requestOf(thread: {
  readonly author_id: string;
  readonly items: ReadonlyArray<Message>;
}): string | undefined {
  const [first] = thread.items.toSorted(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  );
  return first?.type === "note" && first.author_id === thread.author_id ? first.id : undefined;
}

/** A question a Task waits on: without a Message, one the page cannot show. */
export interface Awaited {
  readonly id: string;
  /** Its first words, its Author and its address, when the page can read it. */
  readonly question?: {
    readonly title: string;
    readonly message: Message;
    readonly href: string;
  };
}

function awaitedAs(message: Message | undefined, href: string): Awaited["question"] {
  const title = message?.body === undefined ? undefined : messageTitle(message.body).title;
  return message === undefined || title === undefined ? undefined : { title, message, href };
}

/**
 * The questions `ids` that a Task waits on, each with its words where the reader can find it: on the
 * page, on another page of the Thread, or in another Thread when it awaits them in their Inbox. The
 * API reads no Message by its identifier alone, so that any other one cannot be shown.
 */
export async function questionsAwaited(
  api: Api,
  request: Request,
  projectId: string,
  thread: { readonly id: string; readonly items: ReadonlyArray<Message>; readonly whole: boolean },
  ids: ReadonlyArray<string>,
): Promise<Array<Awaited>> {
  const here = new Map(thread.items.map((message) => [message.id, message]));
  const elsewhere = ids.filter((id) => !here.has(id));
  const items =
    elsewhere.length === 0 ? [] : await itemsOf(api, request, projectId, thread, elsewhere);
  const found = new Map(
    (await showItems(api, request, items)).map((shown) => [shown.item.message_id, shown]),
  );
  return ids.map((id) => {
    const shown = found.get(id);
    const question = here.has(id)
      ? awaitedAs(here.get(id), `#${id}`)
      : shown === undefined
        ? undefined
        : awaitedAs(shown.message, threadLink(shown));
    return question === undefined ? { id } : { id, question };
  });
}

/** Where to look for the questions `ids`: the Threads the Inbox names, else the rest of this one. */
async function itemsOf(
  api: Api,
  request: Request,
  projectId: string,
  thread: { readonly id: string; readonly whole: boolean },
  ids: ReadonlyArray<string>,
): Promise<Array<InboxItem>> {
  const query = new URLSearchParams({ project_id: projectId, limit: "100" });
  // Without the Inbox, the page still shows, and says that it cannot show the question.
  const inbox = await readAsOwner(api, request, `/auth/inbox?${query}`, InboxPage).catch(
    () => undefined,
  );
  return ids.flatMap((id) => {
    const item = inbox?.items.find((each) => each.message_id === id);
    if (item !== undefined) {
      return [item];
    }
    return thread.whole
      ? []
      : [
          {
            id,
            kind: "addressed",
            project_id: projectId,
            thread_id: thread.id,
            message_id: id,
            created_at: "",
          },
        ];
  });
}

/** The titles of the Tasks `ids`, but for those the reader cannot read. */
export async function titlesOf(
  api: Api,
  request: Request,
  projectId: string,
  ids: ReadonlyArray<string>,
): Promise<Array<[id: string, title: string]>> {
  const read = await Promise.all(
    ids.map((id) =>
      readAsOwner(api, request, `/v1/projects/${projectId}/tasks/${id}`, Task).catch(
        () => undefined,
      ),
    ),
  );
  return read.flatMap((task): Array<[string, string]> =>
    task === undefined ? [] : [[task.id, task.title]],
  );
}

/** A priority as a page shows it: "High". */
export function priorityName(priority: string): string {
  return `${priority.charAt(0).toUpperCase()}${priority.slice(1)}`;
}
