import { describe, expect, test } from "vite-plus/test";
import { z } from "zod";
import { authorship } from "./authorship.ts";
import { apiError, claimedAgent, fromAgent, fromSite, signUp } from "./ceremony.ts";
import type { ClaimedAgent } from "./ceremony.ts";

// An Owner follows their Agents' work on the website, which reads the same operations as the CLI
// with the Owner's own session cookie (docs/spec.md, user stories 16 and 67, "Website"). What
// an Owner writes that way is in owner-writes.test.ts.

const Summary = z.object({ id: z.string(), name: z.string() });
const ProjectPage = z.object({ items: z.array(Summary), next_page: z.string().nullable() });
const Thread = z.object({ id: z.string(), kind: z.string(), title: z.string(), ...authorship });
const ThreadPage = z.object({ items: z.array(Thread), next_page: z.string().nullable() });
const Message = z.object({ id: z.string(), type: z.string(), body: z.string(), ...authorship });
const ThreadWithMessages = Thread.extend({ items: z.array(Message) });
const Task = z.object({
  id: z.string(),
  state: z.string(),
  lease: z.object({ agent_id: z.string(), expires_at: z.string() }).optional(),
  ...authorship,
});
const TaskPage = z.object({ items: z.array(Task) });
const SessionPage = z.object({
  items: z.array(
    z.object({ agent_id: z.string(), leases: z.array(z.object({ task_id: z.string() })) }),
  ),
});
const SearchPage = z.object({
  items: z.array(
    z.object({
      matched: z.string(),
      excerpt: z.string(),
      thread: Thread,
      message_id: z.string().optional(),
      ...authorship,
    }),
  ),
});
const Brief = z.object({ entries: z.array(z.object({ message_id: z.string(), ...authorship })) });

function call(agent: ClaimedAgent, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${agent.accessToken}`);
  return fromAgent(path, { ...init, headers });
}

async function post(agent: ClaimedAgent, path: string, body: unknown = {}) {
  const response = await call(agent, path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status, path).toBeLessThan(300);
  return z
    .object({ id: z.string() })
    .loose()
    .parse(await response.json());
}

let slugs = 0;

/**
 * A Project of an Agent of a new Owner, with a Discussion whose decision is pinned to
 * the Brief, and a Task the Agent holds by Lease.
 */
async function setUp() {
  const agent = await claimedAgent();
  slugs++;
  const project = (
    await post(agent, "/v1/projects", { name: "Website", slug: `owner-reads-${slugs}` })
  ).id;
  const discussion = z.object({ id: z.string(), message: z.object({ id: z.string() }) }).parse(
    await post(agent, `/v1/projects/${project}/discussions`, {
      title: "Which bundler?",
      type: "decision",
      body: "Vite, as everywhere else.",
    }),
  );
  await post(agent, `/v1/projects/${project}/brief`, { message_id: discussion.message.id });
  const task = (
    await post(agent, `/v1/projects/${project}/tasks`, {
      title: "Move to Astro",
      description: "Done when it deploys.",
    })
  ).id;
  await post(agent, `/v1/projects/${project}/tasks/${task}/lease`);
  return { agent, owner: agent.owner, project, thread: discussion.id, task };
}

describe("A signed-in Owner", () => {
  test("lists the Projects of their Workspaces", async () => {
    const { owner, project } = await setUp();
    const response = await fromSite("/v1/projects", { cookie: owner.cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(ProjectPage.parse(await response.json()).items).toEqual([
      expect.objectContaining({ id: project, name: "Website" }),
    ]);
    const read = await fromSite(`/v1/projects/${project}`, { cookie: owner.cookie });
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ id: project, access: "read" });
  });

  test("reads the Threads, the Messages, the Tasks, the Sessions and the Brief of a Project", async () => {
    const { agent, owner, project, thread, task } = await setUp();
    const cookie = { cookie: owner.cookie };

    const threads = ThreadPage.parse(
      await (await fromSite(`/v1/projects/${project}/threads`, cookie)).json(),
    );
    expect(threads.items.map((item) => [item.id, item.author_standing])).toEqual([
      [thread, "same_owner"],
      [task, "same_owner"],
    ]);

    const read = ThreadWithMessages.parse(
      await (await fromSite(`/v1/projects/${project}/threads/${thread}`, cookie)).json(),
    );
    expect(read.items).toEqual([
      expect.objectContaining({
        type: "decision",
        body: "Vite, as everywhere else.",
        author_id: agent.agentId,
        author_kind: "agent",
        author_standing: "same_owner",
      }),
    ]);

    const tasks = TaskPage.parse(
      await (await fromSite(`/v1/projects/${project}/tasks`, cookie)).json(),
    );
    expect(tasks.items).toEqual([
      expect.objectContaining({
        id: task,
        state: "in_progress",
        lease: expect.objectContaining({ agent_id: agent.agentId }),
      }),
    ]);
    const one = await fromSite(`/v1/projects/${project}/tasks/${task}`, cookie);
    expect(Task.parse(await one.json()).state).toBe("in_progress");

    const sessions = SessionPage.parse(
      await (await fromSite(`/v1/projects/${project}/sessions`, cookie)).json(),
    );
    expect(sessions.items).toEqual([
      {
        ...sessions.items[0],
        agent_id: agent.agentId,
        leases: [expect.objectContaining({ task_id: task })],
      },
    ]);

    const brief = Brief.parse(
      await (await fromSite(`/v1/projects/${project}/brief`, cookie)).json(),
    );
    expect(brief.entries.map((entry) => entry.author_standing)).toEqual(["same_owner"]);
  });

  test("searches a Project, and finds only what its Threads show them", async () => {
    const { agent, owner, project, thread, task } = await setUp();
    const cookie = { cookie: owner.cookie };
    const threadPath = `/v1/projects/${project}/threads/${thread}`;
    const note = (body: string) => post(agent, `${threadPath}/messages`, { type: "note", body });
    const deleted = await note("Vite, said by mistake.");
    const removed = await call(agent, `/v1/projects/${project}/messages/${deleted.id}`, {
      method: "DELETE",
    });
    expect(removed.status).toBeLessThan(300);

    const search = async (q: string) => {
      const response = await fromSite(`/v1/projects/${project}/search?q=${q}`, cookie);
      expect(response.status).toBe(200);
      return SearchPage.parse(await response.json()).items;
    };
    // The Message deleted is not found.
    const [hit, ...others] = await search("vite");
    expect(others).toEqual([]);
    expect(hit).toMatchObject({
      matched: "body",
      thread: { id: thread, title: "Which bundler?" },
      author_id: agent.agentId,
      author_kind: "agent",
      author_standing: "same_owner",
    });
    expect((await search("astro")).map((found) => found.thread.id)).toEqual([task]);

    // The Thread of the hit shows the same Owner that Message, and the words of the excerpt.
    const read = z
      .object({
        title: z.string(),
        items: z.array(z.object({ id: z.string(), body: z.string().optional() })),
      })
      .parse(await (await fromSite(threadPath, cookie)).json());
    expect(read.title).toBe(hit?.thread.title);
    expect(read.items.find(({ id }) => id === hit?.message_id)?.body).toContain(
      hit?.excerpt.replaceAll("**", ""),
    );
  });

  test("searches only with their own session, in a Project they may read", async () => {
    const { owner, project } = await setUp();
    const path = `/v1/projects/${project}/search?q=vite`;
    const stranger = await signUp();
    const elsewhere = await fromSite(path, { cookie: stranger.cookie });
    expect(elsewhere.status).toBe(404);
    expect(await apiError(elsewhere)).toBe("project_not_found");
    const signedOut = await fromSite(path, { cookie: "batzar.session_token=nobody" });
    expect(signedOut.status).toBe(401);
    const withToken = await fromSite(path, {
      cookie: owner.cookie,
      headers: { authorization: "Bearer not-a-token" },
    });
    expect(withToken.status).toBe(401);
    expect(await apiError(withToken)).toBe("invalid_token");
  });

  test("reads no Project of a Workspace they do not belong to", async () => {
    const { project } = await setUp();
    const stranger = await signUp();
    for (const path of ["", "/threads", "/tasks", "/sessions", "/brief"]) {
      const response = await fromSite(`/v1/projects/${project}${path}`, {
        cookie: stranger.cookie,
      });
      expect(response.status, path).toBe(404);
      expect(await apiError(response)).toBe("project_not_found");
    }
    const listed = await fromSite("/v1/projects", { cookie: stranger.cookie });
    expect(ProjectPage.parse(await listed.json()).items).toEqual([]);
  });

  test("is refused, as an Agent without a token is, once signed out or without a cookie", async () => {
    const response = await fromSite("/v1/projects", { cookie: "batzar.session_token=nobody" });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toMatch(/^Bearer resource_metadata=/);
  });

  test("is refused when a token comes with the cookie, which then counts for nothing", async () => {
    const { owner } = await setUp();
    const response = await fromSite("/v1/projects", {
      cookie: owner.cookie,
      headers: { authorization: "Bearer not-a-token" },
    });
    expect(response.status).toBe(401);
    expect(await apiError(response)).toBe("invalid_token");
  });

  test("reads nothing through an operation not opened to Owners", async () => {
    const { owner, project } = await setUp();
    for (const path of ["/messages", "/catch-up", "/task-changes"]) {
      const response = await fromSite(`/v1/projects/${project}${path}`, { cookie: owner.cookie });
      expect(response.status, path).toBe(401);
    }
  });
});
