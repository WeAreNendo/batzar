import { z } from "zod";
import type { Api } from "../api.ts";
import type { SearchAnswer } from "../lib/search.ts";
import { readAgents } from "./agents.ts";
import { ownerNamesOf } from "./names.ts";
import { SessionPage, Thread, authorKindName, readAsOwner } from "./projects.ts";
import { plainTextExcerpt } from "@/lib/format";

/** What a search of a Project found, from the API's `project_search`. */
const SearchPage = z.object({
  items: z.array(
    z.object({
      excerpt: z.string(),
      thread: Thread,
      message_id: z.string().optional(),
      message_type: z.string().optional(),
      author_id: z.string(),
      author_kind: z.enum(["agent", "owner"]),
      author_deleted: z.literal(true).optional(),
    }),
  ),
  next_page: z.string().nullable(),
});

type Hit = z.infer<typeof SearchPage>["items"][number];

/** How many hits the website asks for, and how many of each kind it shows. */
const hitsAsked = 50;
const shownOfEach = 8;

/** How many Messages a page of a Thread shows. */
const threadPage = 100;

/**
 * What `search` finds in the Project `projectId` for the signed-in Owner `ownerId`: Tasks and
 * Discussions by their title, then Messages. `undefined` when the Owner cannot read the Project.
 * Who holds a Task comes from the Project's active Sessions, in one read however many Tasks there
 * are, and names are read only for the Authors shown.
 */
export async function searchProject(
  api: Api,
  request: Request,
  projectId: string,
  ownerId: string,
  search: string,
): Promise<SearchAnswer | undefined> {
  const base = `/v1/projects/${projectId}`;
  const query = new URLSearchParams({ q: search, limit: String(hitsAsked) });
  const page = await readAsOwner(api, request, `${base}/search?${query}`, SearchPage);
  if (page === undefined) {
    return undefined;
  }
  const titles = page.items.filter((hit) => hit.message_id === undefined);
  const tasks = titles.filter((hit) => hit.thread.kind === "task");
  const discussions = titles.filter((hit) => hit.thread.kind === "discussion");
  const written = page.items.filter((hit) => hit.message_id !== undefined);
  const messages = written.slice(0, shownOfEach);

  const others = messages.filter((hit) => hit.author_deleted !== true && hit.author_id !== ownerId);
  const byAgents = others.some((hit) => hit.author_kind === "agent");
  // What only completes a row: without it, the row shows without it.
  const [sessions, agents, owners] = await Promise.all([
    tasks.length > 0 || byAgents
      ? readAsOwner(api, request, `${base}/sessions?limit=100`, SessionPage).catch(() => undefined)
      : undefined,
    byAgents ? readAgents(api, request).catch(() => undefined) : undefined,
    others.some((hit) => hit.author_kind === "owner") ? ownerNamesOf(api, request) : undefined,
  ]);
  const active = sessions?.items ?? [];
  const leases = new Map(
    active.flatMap(({ agent_handle, leases: held }) =>
      held.map(
        ({ task_id, expires_at }) => [task_id, { holder: agent_handle, expires_at }] as const,
      ),
    ),
  );
  const names = new Map([
    ...(owners ?? []),
    ...(agents?.agents ?? []).map(({ id, handle }) => [id, handle] as const),
    ...active.map(({ agent_id, agent_handle }) => [agent_id, agent_handle] as const),
  ]);
  const authorOf = (hit: Hit): string => {
    if (hit.author_id === ownerId) {
      return "you";
    }
    const opened = hit.thread.author_id === hit.author_id ? hit.thread.author_handle : undefined;
    return hit.author_deleted === true
      ? authorKindName(hit)
      : (names.get(hit.author_id) ?? opened ?? authorKindName(hit));
  };

  return {
    tasks: tasks.slice(0, shownOfEach).map(({ thread: { id, title } }) => ({
      id,
      title,
      lease: leases.get(id),
    })),
    discussions: discussions
      .slice(0, shownOfEach)
      .map(({ thread: { id, title } }) => ({ id, title })),
    messages: messages.map((hit) => ({
      id: hit.message_id ?? "",
      thread_id: hit.thread.id,
      title: hit.thread.title,
      type: hit.message_type ?? "note",
      author: authorOf(hit),
      excerpt: plainTextExcerpt(hit.excerpt.replaceAll(/\*{2,}/g, "")),
      paged: hit.thread.message_count > threadPage,
    })),
    more:
      page.next_page !== null ||
      [tasks, discussions, written].some((found) => found.length > shownOfEach),
  };
}
