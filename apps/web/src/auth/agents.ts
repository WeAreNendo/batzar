import { z } from "zod";
import { Scope } from "./claim.ts";
import type { Api } from "../api.ts";
import { ApiFailure } from "./failure.ts";

/** An Agent as its Owner sees it. */
export const OwnedAgent = z.object({
  id: z.string(),
  handle: z.string(),
  scope: Scope,
  scope_description: z.string(),
  created_at: z.string(),
  last_active_at: z.string().nullable(),
  identity_expires_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  /** A Project where a Session of the Agent is active; optional while an older API answers. */
  working_in: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
  /** Currently held Leases across the Owner's Projects; optional while an older API answers. */
  active_leases: z.number().int().nonnegative().optional(),
  /** The Projects those Leases are in; optional while an older API answers. */
  leases_in: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        active_leases: z.number().int().nonnegative(),
      }),
    )
    .optional(),
});

export type OwnedAgent = z.infer<typeof OwnedAgent>;

/** A Project as `GET /auth/agents` lists it, with its last write and active Leases. */
export const OwnedProject = z.object({
  id: z.string(),
  /** Its Workspace; optional while an older API answers. */
  workspace_id: z.string().optional(),
  slug: z.string(),
  name: z.string(),
  /** When the last write in the Project happened; optional while an older API answers. */
  last_activity_at: z.string().nullable().optional(),
  /** Currently held, non-lapsed Leases in the Project; optional while an older API answers. */
  active_leases: z.number().int().nonnegative().optional(),
});

export type OwnedProject = z.infer<typeof OwnedProject>;

/** What the API's `GET /auth/agents` says: the Owner's Agents, and what a scope is chosen from. */
export const AgentsPage = z.object({
  agents: z.array(OwnedAgent),
  count: z.number(),
  limit: z.number(),
  workspaces: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  projects: z.array(OwnedProject),
});

export type AgentsPage = z.infer<typeof AgentsPage>;

/** Whether the Owner has an Agent of their own: claimed, and not revoked. */
export function ownsAgent(page: AgentsPage): boolean {
  return page.agents.some((agent) => agent.revoked_at === null);
}

/** The signed-in Owner's Agents, asked of the API with the Owner's cookies. */
export async function readAgents(api: Api, request: Request): Promise<AgentsPage> {
  const response = await api.fetch(
    new Request(new URL("/auth/agents", request.url), {
      headers: { cookie: request.headers.get("cookie") ?? "" },
    }),
  );
  if (!response.ok) {
    throw new ApiFailure(response, "GET /auth/agents");
  }
  return AgentsPage.parse(await response.json());
}
