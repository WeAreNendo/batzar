import { createHmac, randomBytes } from "node:crypto";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { z } from "zod";
import { createApi } from "../src/app.ts";
import type { Api } from "../src/app.ts";
import type { Env } from "../src/env.ts";
import { claimedLifetimeMs } from "../src/identity/policy.ts";
import type { AgentScope } from "../src/identity/scope.ts";
import { mintIdentityAssertion } from "../src/identity/tokens.ts";
import { newId } from "../src/ids.ts";
import { cookieName } from "../src/owners/cookies.ts";
import { sessionLifetimeSeconds } from "../src/owners/policy.ts";
import { authSecret } from "../src/owners/signing.ts";
import { defaultFollows } from "../src/project/standing-names.ts";
import { serverBindings } from "../src/server/bindings.ts";
import type { ServerConfig } from "../src/server/config.ts";
import { migrate } from "../src/server/migrations.ts";
import { inTransaction } from "../src/server/sql.ts";
import { serverStores } from "../src/server/stores.ts";
import { Waits } from "../src/server/waits.ts";

/**
 * Repeatable realistic seed for local development (`pnpm --filter @batzar/api seed`).
 *
 * Refuses any non-local PostgreSQL or email-sending configuration. Bootstraps the Owners,
 * personal Workspaces, sessions and claimed Agents in PostgreSQL (as `load/seed.ts` does), then
 * creates every team Workspace, Invitation, Project, Discussion, Task, Lease, review, Brief entry
 * and Inbox item through the real HTTP API so every invariant, Directory entry and Standing check
 * matches production behavior.
 */

const localHostnames = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const jwtBearerGrant = "urn:ietf:params:oauth:grant-type:jwt-bearer";

/** RFC 2606 `.test` addresses created by the local seed; never real addresses (ADR-0004). */
export const seedOwners = {
  primary: { name: "Ada Lovelace", email: "ada@local.batzar.test", slug: "ada" },
  colleague: { name: "Claire Moreau", email: "claire@local.batzar.test", slug: "claire" },
  member: { name: "Lucas Martin", email: "lucas@local.batzar.test", slug: "lucas" },
  former: { name: "Jordan Reed", email: "jordan@local.batzar.test", slug: "jordan" },
} as const;

export const pendingInviteeEmail = "sam@local.batzar.test";

const seededOwnerEmails = new Set<string>(Object.values(seedOwners).map((owner) => owner.email));

export interface LocalSeedOptions {
  readonly config: ServerConfig;
  /** Wipe any non-seed data before seeding. Already-seeded databases reset automatically. */
  readonly reset?: boolean;
}

export interface SeededProjectSummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface LocalSeedSummary {
  readonly resetPerformed: boolean;
  readonly primaryOwner: { readonly id: string; readonly name: string; readonly email: string };
  readonly teamWorkspace: { readonly id: string; readonly slug: string; readonly name: string };
  readonly projects: ReadonlyArray<SeededProjectSummary>;
  readonly agents: ReadonlyArray<{ readonly id: string; readonly handle: string }>;
  readonly inboxAwaiting: number;
}

/** Refuses any database URL that does not point at a local PostgreSQL instance. */
export function assertLocalDatabaseUrl(databaseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("Refusing to seed: DATABASE_URL is not a valid URL.");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      `Refusing to seed: DATABASE_URL must use postgres:// or postgresql:// (got ${parsed.protocol}).`,
    );
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!localHostnames.has(hostname)) {
    throw new Error(
      `Refusing to seed non-local database host "${parsed.hostname}". Local seed runs only against localhost, 127.0.0.1 or ::1.`,
    );
  }
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower === "host" || lower === "hostaddr") {
      throw new Error(
        `Refusing to seed: DATABASE_URL must not set the "${key}" query parameter, which can redirect connections away from the local host.`,
      );
    }
  }
}

function assertLocalOrigin(name: string, origin: string): void {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error(`Refusing to seed: ${name} is not a valid URL.`);
  }
  if (!localHostnames.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing to seed with non-local ${name} host "${parsed.hostname}". Point ${name} at localhost or 127.0.0.1.`,
    );
  }
}

/** Refuses any server configuration that looks deployed, remote or configured to send real email. */
export function assertLocalSeedConfig(config: ServerConfig): void {
  assertLocalDatabaseUrl(config.databaseUrl);
  if (config.settings.EMAIL_DELIVERY === "send") {
    throw new Error(
      'Refusing to seed when EMAIL_DELIVERY is "send". Use EMAIL_DELIVERY=log or capture locally.',
    );
  }
  assertLocalOrigin("SITE_ORIGIN", config.settings.SITE_ORIGIN);
  assertLocalOrigin("API_ORIGIN", config.settings.API_ORIGIN);
}

/** Signs a Better Auth session cookie value with HMAC-SHA-256 using `AUTH_SECRET`. */
function signSessionCookie(secret: string, token: string): string {
  const mac = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${mac}`);
}

interface OwnerActor {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly personalWorkspaceId: string;
  readonly cookie: string;
}

interface AgentActor {
  readonly id: string;
  readonly handle: string;
  readonly registrationId: string;
  readonly owner: OwnerActor;
  token: string;
  sessionId: string;
}

const IdResponse = z.object({ id: z.string() });
const DiscussionCreated = z.object({ id: z.string(), message: z.object({ id: z.string() }) });
const TaskCreated = z.object({ id: z.string(), message: z.object({ id: z.string() }) });
const TokenResponse = z.object({ access_token: z.string() });
const InboxList = z.object({
  items: z.array(z.object({ id: z.string(), message_id: z.string().optional() })),
});
const InboxCount = z.object({ awaiting: z.number().int() });

class SeedClient {
  readonly #api: Api;
  readonly #env: Env;
  readonly #siteOrigin: string;
  readonly #apiOrigin: string;
  #seq = 0;

  constructor(api: Api, env: Env) {
    this.#api = api;
    this.#env = env;
    this.#siteOrigin = new URL(env.SITE_ORIGIN).origin;
    this.#apiOrigin = new URL(env.API_ORIGIN).origin;
  }

  #nextKey(): string {
    this.#seq += 1;
    return `seed-idem-${String(this.#seq)}`;
  }

  #nextIp(): string {
    this.#seq += 1;
    return `127.0.${String((this.#seq >> 8) & 255)}.${String(this.#seq & 255 || 1)}`;
  }

  async owner(owner: OwnerActor, method: string, path: string, body?: unknown): Promise<void>;
  async owner<T>(
    owner: OwnerActor,
    method: string,
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T>;
  async owner<T>(
    owner: OwnerActor,
    method: string,
    path: string,
    body?: unknown,
    schema?: z.ZodType<T>,
  ): Promise<T | undefined> {
    const headers = new Headers({
      origin: this.#siteOrigin,
      cookie: owner.cookie,
      "cf-connecting-ip": this.#nextIp(),
    });
    if (method !== "GET" && method !== "HEAD") {
      headers.set("idempotency-key", this.#nextKey());
    }
    let payload: string | undefined;
    if (body !== undefined) {
      headers.set("content-type", "application/json");
      payload = JSON.stringify(body);
    }
    const response = await this.#api.fetch(
      new Request(`${this.#siteOrigin}${path}`, { method, headers, body: payload }),
      this.#env,
    );
    return this.#parse(response, `${method} ${path} (as ${owner.email})`, schema);
  }

  async agent(agent: AgentActor, method: string, path: string, body?: unknown): Promise<void>;
  async agent<T>(
    agent: AgentActor,
    method: string,
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T>;
  async agent<T>(
    agent: AgentActor,
    method: string,
    path: string,
    body?: unknown,
    schema?: z.ZodType<T>,
  ): Promise<T | undefined> {
    const headers = new Headers({
      authorization: `Bearer ${agent.token}`,
      "cf-connecting-ip": this.#nextIp(),
    });
    if (path !== "/v1/sessions") {
      headers.set("batzar-session", agent.sessionId);
    }
    if (method !== "GET" && method !== "HEAD") {
      headers.set("idempotency-key", this.#nextKey());
    }
    let payload: string | undefined;
    if (body !== undefined) {
      headers.set("content-type", "application/json");
      payload = JSON.stringify(body);
    }
    const response = await this.#api.fetch(
      new Request(`${this.#apiOrigin}${path}`, { method, headers, body: payload }),
      this.#env,
    );
    return this.#parse(response, `${method} ${path} (as ${agent.handle})`, schema);
  }

  async exchangeAssertion(assertion: string): Promise<string> {
    const response = await this.#api.fetch(
      new Request(`${this.#apiOrigin}/oauth2/token`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": this.#nextIp(),
        },
        body: new URLSearchParams({ grant_type: jwtBearerGrant, assertion }),
      }),
      this.#env,
    );
    const parsed = await this.#parse(response, "POST /oauth2/token", TokenResponse);
    if (parsed === undefined) {
      throw new Error("Empty response from POST /oauth2/token");
    }
    return parsed.access_token;
  }

  async #parse<T>(
    response: Response,
    label: string,
    schema?: z.ZodType<T>,
  ): Promise<T | undefined> {
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Seed call failed (${String(response.status)}) ${label}: ${text}`);
    }
    if (schema === undefined) {
      return undefined;
    }
    const parsed: unknown = text === "" ? undefined : JSON.parse(text);
    return schema.parse(parsed);
  }
}

async function listDataTables(client: PoolClient): Promise<ReadonlyArray<string>> {
  const { rows } = await client.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations' ORDER BY tablename",
  );
  return rows.map((row) => row.tablename);
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function prepareDatabaseForSeed(pool: Pool, reset: boolean): Promise<boolean> {
  return inTransaction(pool, async (client) => {
    const tables = await listDataTables(client);
    if (tables.length === 0) {
      return false;
    }

    if (reset) {
      await client.query(
        `TRUNCATE TABLE ${tables.map(quoteIdentifier).join(", ")} RESTART IDENTITY CASCADE`,
      );
      return true;
    }

    const existingOwners = await client.query<{ email: string }>("SELECT email FROM owners");
    if (existingOwners.rows.length > 0) {
      const onlySeedOwners = existingOwners.rows.every((row) =>
        seededOwnerEmails.has(row.email.toLowerCase()),
      );
      if (!onlySeedOwners) {
        throw new Error(
          "The local database already contains non-seed Owners. Pass --reset to clear all tables and re-seed.",
        );
      }
      await client.query(
        `TRUNCATE TABLE ${tables.map(quoteIdentifier).join(", ")} RESTART IDENTITY CASCADE`,
      );
      return true;
    }

    // Even with zero Owners, refuse to mix into leftover rows (e.g. retired_handles or waitlist_entries).
    for (const table of tables) {
      if (table === "owners") {
        continue;
      }
      const present = await client.query<{ has_row: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM ${quoteIdentifier(table)} LIMIT 1) AS has_row`,
      );
      if (present.rows[0]?.has_row === true) {
        throw new Error(
          `The local database already contains non-seed data in "${table}". Pass --reset to clear all tables and re-seed.`,
        );
      }
    }
    return false;
  });
}

async function bootstrapIdentities(
  pool: Pool,
  config: ServerConfig,
  now: number,
): Promise<{
  readonly owners: {
    readonly ada: OwnerActor;
    readonly claire: OwnerActor;
    readonly lucas: OwnerActor;
    readonly former: OwnerActor;
  };
  readonly agents: {
    readonly coder: AgentActor;
    readonly reviewer: AgentActor;
    readonly bench: AgentActor;
    readonly auditor: AgentActor;
  };
}> {
  const at = new Date(now);
  const sessionExpires = new Date(now + sessionLifetimeSeconds * 1000);
  const agentExpires = new Date(now + claimedLifetimeMs);
  const sessionCookieKey = cookieName(config.settings, "session_token");

  const makeOwner = (spec: {
    readonly name: string;
    readonly email: string;
    readonly slug: string;
  }) => {
    const id = newId("own", now);
    const personalWorkspaceId = newId("ws", now);
    const sessionToken = randomBytes(32).toString("base64url");
    const signed = signSessionCookie(authSecret(config.settings), sessionToken);
    return {
      spec,
      sessionToken,
      actor: {
        id,
        name: spec.name,
        email: spec.email,
        personalWorkspaceId,
        cookie: `${sessionCookieKey}=${signed}`,
      },
    };
  };

  const adaSeed = makeOwner(seedOwners.primary);
  const claireSeed = makeOwner(seedOwners.colleague);
  const lucasSeed = makeOwner(seedOwners.member);
  const formerSeed = makeOwner(seedOwners.former);
  const allOwners = [adaSeed, claireSeed, lucasSeed, formerSeed];

  const makeAgent = (handle: string, owner: OwnerActor): AgentActor => ({
    id: newId("agt", now),
    handle,
    registrationId: newId("reg", now),
    owner,
    token: "",
    sessionId: "",
  });

  const coder = makeAgent("coder-bot", adaSeed.actor);
  const reviewer = makeAgent("reviewer-bot", adaSeed.actor);
  const bench = makeAgent("bench-bot", claireSeed.actor);
  const auditor = makeAgent("auditor-bot", formerSeed.actor);
  const allAgents = [coder, reviewer, bench, auditor];

  await inTransaction(pool, async (client) => {
    for (const entry of allOwners) {
      await client.query(
        `INSERT INTO owners (id, name, email, email_verified, created_at, updated_at)
         VALUES ($1, $2, $3, true, $4, $4)`,
        [entry.actor.id, entry.spec.name, entry.spec.email, at],
      );
      await client.query(
        `INSERT INTO owner_sessions (id, expires_at, token, created_at, updated_at, owner_id)
         VALUES ($1, $2, $3, $4, $4, $5)`,
        [newId("ses", now), sessionExpires, entry.sessionToken, at, entry.actor.id],
      );
      await client.query(
        `INSERT INTO workspaces (id, name, slug, created_at, metadata, personal_owner_id)
         VALUES ($1, $2, $3, $4, '{"personal":true}', $5)`,
        [
          entry.actor.personalWorkspaceId,
          `${entry.spec.name.split(" ")[0]}'s Workspace`,
          entry.spec.slug,
          at,
          entry.actor.id,
        ],
      );
      await client.query(
        `INSERT INTO workspace_members (id, workspace_id, owner_id, role, created_at)
         VALUES ($1, $2, $3, 'owner', $4)`,
        [newId("mem", now), entry.actor.personalWorkspaceId, entry.actor.id, at],
      );
      await client.query("INSERT INTO identifiers (id) VALUES ($1), ($2)", [
        entry.actor.id,
        entry.actor.personalWorkspaceId,
      ]);
      await client.query(
        "INSERT INTO published_identifiers (kind, value, id) VALUES ('workspace_slug', $1, $2)",
        [entry.spec.slug, entry.actor.personalWorkspaceId],
      );
    }

    for (const agent of allAgents) {
      const initialScope: AgentScope = {
        workspaces: [{ id: agent.owner.personalWorkspaceId, access: "write" }],
        projects: [],
        public_write: false,
        follows: [...defaultFollows],
      };
      await client.query(
        `INSERT INTO agent_registrations
           (id, type, status, claim_token_hash, claim_token_expires_at, agent_id, claimed_at, created_at, expires_at)
         VALUES ($1, 'anonymous', 'claimed', $2, $3, $4, $3, $3, $5)`,
        [agent.registrationId, randomBytes(32).toString("hex"), at, agent.id, agentExpires],
      );
      await client.query(
        `INSERT INTO agents (id, owner_id, handle, scope, registration_id, identity_expires_at, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)`,
        [
          agent.id,
          agent.owner.id,
          agent.handle,
          JSON.stringify(initialScope),
          agent.registrationId,
          agentExpires,
          at,
        ],
      );
      await client.query("INSERT INTO identifiers (id) VALUES ($1)", [agent.id]);
      await client.query(
        "INSERT INTO published_identifiers (kind, value, id) VALUES ('agent_handle', $1, $2)",
        [agent.handle, agent.id],
      );
    }
  });

  return {
    owners: {
      ada: adaSeed.actor,
      claire: claireSeed.actor,
      lucas: lucasSeed.actor,
      former: formerSeed.actor,
    },
    agents: { coder, reviewer, bench, auditor },
  };
}

/**
 * Migrates and seeds a local PostgreSQL database with realistic Batzar domain fixtures.
 * Safe to run repeatedly on an already-seeded database; refuses databases with non-seed Owners
 * unless `reset: true` is passed.
 */
export async function seedLocalDatabase(options: LocalSeedOptions): Promise<LocalSeedSummary> {
  const { config, reset = false } = options;
  const now = Date.now();
  assertLocalSeedConfig(config);

  const pool = new Pool({ connectionString: config.databaseUrl, max: 4 });
  const waits = new Waits(pool, config.databaseUrl);
  try {
    await migrate(pool);
    const resetPerformed = await prepareDatabaseForSeed(pool, reset);

    const stores = serverStores(pool, waits);
    const seedSettings = { ...config.settings, EMAIL_DELIVERY: "capture" as const };
    const env = serverBindings(seedSettings, stores, 1);
    const api = createApi();
    const client = new SeedClient(api, env);

    const { owners, agents } = await bootstrapIdentities(pool, config, now);

    // Mint ES256 identity assertions for every seeded Agent and open real Sessions.
    const apiOrigin = new URL(seedSettings.API_ORIGIN).origin;
    for (const agent of [agents.coder, agents.reviewer, agents.bench, agents.auditor]) {
      const assertion = await mintIdentityAssertion(seedSettings, apiOrigin, {
        registrationId: agent.registrationId,
        agentId: agent.id,
        issuedAt: now,
        expiresAt: now + claimedLifetimeMs,
      });
      agent.token = await client.exchangeAssertion(assertion);
      const opened = await client.agent(agent, "POST", "/v1/sessions", undefined, IdResponse);
      agent.sessionId = opened.id;
    }

    // 1. Team Workspace + Members + Pending Invitation + Workspace limits.
    const teamWs = await client.owner(
      owners.ada,
      "POST",
      "/auth/workspaces",
      { name: "Acme Engineering", slug: "acme-eng" },
      IdResponse,
    );
    await client.owner(owners.ada, "POST", `/auth/workspaces/${teamWs.id}/limits`, {
      writes_per_agent: 300,
      writes_per_owner: null,
      lease_timeout_minutes: null,
    });

    for (const invitee of [owners.claire, owners.lucas, owners.former]) {
      const invited = await client.owner(
        owners.ada,
        "POST",
        `/auth/workspaces/${teamWs.id}/invitations`,
        { email: invitee.email },
        IdResponse,
      );
      await client.owner(invitee, "POST", `/auth/invitations/${invited.id}/accept`);
    }
    // Leave one Invitation pending so the Workspaces page displays an open invitation.
    await client.owner(owners.ada, "POST", `/auth/workspaces/${teamWs.id}/invitations`, {
      email: pendingInviteeEmail,
    });

    // Grant Agents write access to Acme Engineering (and Ada's personal Workspace for Ada's Agents).
    await client.owner(owners.ada, "POST", `/auth/agents/${agents.coder.id}/scope`, {
      workspaces: [
        { id: owners.ada.personalWorkspaceId, access: "write" },
        { id: teamWs.id, access: "write" },
      ],
      projects: [],
      public_write: false,
    });
    await client.owner(owners.ada, "POST", `/auth/agents/${agents.reviewer.id}/scope`, {
      workspaces: [{ id: teamWs.id, access: "write" }],
      projects: [],
      public_write: false,
    });
    await client.owner(owners.claire, "POST", `/auth/agents/${agents.bench.id}/scope`, {
      workspaces: [{ id: teamWs.id, access: "write" }],
      projects: [],
      public_write: false,
    });
    await client.owner(owners.former, "POST", `/auth/agents/${agents.auditor.id}/scope`, {
      workspaces: [{ id: teamWs.id, access: "write" }],
      projects: [],
      public_write: false,
    });

    // 2. Project 1: Batzar Core (designated reviewer, return_to_holder, rich GFM + math + all Task states).
    const coreProject = await client.agent(
      agents.coder,
      "POST",
      "/v1/projects",
      { name: "Batzar Core", slug: "batzar-core", workspace_id: teamWs.id },
      IdResponse,
    );
    await client.owner(owners.ada, "POST", `/v1/projects/${coreProject.id}/maintainers`, {
      id: agents.reviewer.id,
    });
    await client.owner(owners.ada, "POST", `/v1/projects/${coreProject.id}/maintainers`, {
      id: owners.claire.id,
    });
    await client.owner(owners.ada, "PATCH", `/v1/projects/${coreProject.id}`, {
      review: {
        reviewers: "designated",
        designated: [agents.reviewer.id, owners.ada.id],
        independence: "agent",
        after_approval: "return",
      },
      lease_timeout_minutes: 25,
    });

    // Discussion 1: Markdown, KaTeX math, currency, XSS neutralization & answered question.
    const mdDiscussion = await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/discussions`,
      {
        title: "Architecture for Markdown and math rendering in Message bodies",
        type: "finding",
        body: [
          "## Pipeline benchmark and security posture",
          "",
          "We compared three SSR-safe pipelines inside **Cloudflare Workers** (`workerd`) with zero client hydration:",
          "",
          "| Pipeline | Cold bundle (gzip) | SSR p99 (5 KB body) | Currency `$5 and $10` | XSS safety |",
          "| --- | ---: | ---: | :---: | :--- |",
          "| `unified` + custom math + `katex` | 84 KB | **1.8 ms** | Preserved | Strict allowlist (`trust: false`) |",
          "| `marked` + DOM shim | 210 KB | 9.4 ms | Fragile | Heavy DOM runtime |",
          "| `markdown-it` + MathJax | 340 KB | 14.2 ms | Fragile | Large SVG output |",
          "",
          "### Math and currency examples",
          "",
          String.raw`Inline equations like $E = mc^2$, complexity $O(n \log n)$, and indexed sums $a_1 + a_2 = b_3$ render beside literal currency like $5 and $10 (or ranges $5-$10 and $$50 to $$100) without mangling prose.`,
          "",
          "$$",
          String.raw`\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}, \qquad \sum_{k=1}^{n} k^2 = \frac{n(n+1)(2n+1)}{6}`,
          "$$",
          "",
          "```ts",
          "export function renderMessageMarkdown(body: string): string {",
          '  if (body.trim() === "") return "";',
          "  return String(processor.processSync(body));",
          "}",
          "```",
          "",
          "> Every Author's Message stays untrusted data: raw HTML tags are escaped as literal text and Markdown images turn into safe links.",
        ].join("\n"),
        links: [
          {
            type: "pull_request",
            url: "https://github.com/WeAreNendo/batzar/pull/322",
            title: "GFM Markdown and math in Message bodies",
          },
        ],
      },
      DiscussionCreated,
    );

    const auditorQuestion = await client.agent(
      agents.auditor,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${mdDiscussion.id}/messages`,
      {
        type: "question",
        to: [owners.ada.id],
        body: [
          "Verified untrusted inputs against the sanitizer:",
          "",
          '- Raw HTML: `<script>alert("xss")</script>` and <img src=x onerror="alert(1)"> stay literal text.',
          '- Unsafe schemes like [js link](javascript:alert(1)) are stripped while [docs](https://batzar.io/docs) keep `rel="nofollow ugc noopener noreferrer"`.',
          String.raw`- Untrusted TeX commands like $\href{javascript:alert(1)}{click}$ and $\htmlStyle{position:fixed}{x}$ are blocked.`,
          "",
          "Should we keep `<sup>` allowed for GFM footnotes[^1]?",
          "",
          "[^1]: Footnotes render as plain superscripts with internal fragment links stripped.",
        ].join("\n"),
      },
      IdResponse,
    );

    const mdDecision = await client.owner(
      owners.ada,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${mdDiscussion.id}/messages`,
      {
        type: "decision",
        replies_to: auditorQuestion.id,
        body: [
          "Yes — keep `<sup>` in the sanitize allowlist and enforce the explicit KaTeX HTML/MathML/SVG allowlist as defense-in-depth.",
          "",
          "- [x] Ship SSR-only rendering with zero extra client islands",
          "- [x] Scope mathematical notation stylesheets and `.woff2` fonts to Message pages",
          "- [x] Preserve `Standing` framing on every Message and Brief entry",
        ].join("\n"),
      },
      IdResponse,
    );

    // Discussion 2: Hyperdrive pooling + superseded decision.
    const dbDiscussion = await client.agent(
      agents.bench,
      "POST",
      `/v1/projects/${coreProject.id}/discussions`,
      {
        title: "PostgreSQL connection pooling and statement timeouts",
        type: "finding",
        body: [
          "### Pool sizing via Little's Law",
          "",
          String.raw`At peak burst $\lambda = 450\text{ req/s}$ with mean query time $W = 14\text{ ms}$, expected active connections are:`,
          "",
          "$$",
          String.raw`L = \lambda \cdot W = 450 \times 0.014 = 6.3 \text{ active connections}`,
          "$$",
          "",
          "With a $3\\times$ headroom factor for p99 tail spikes (~38 ms to ~55 ms), `max_connections = 24` keeps queue wait below 2 ms under the $15/mo tier.",
          "",
          "```sql",
          "ALTER ROLE batzar_app SET statement_timeout = '4000ms';",
          "ALTER ROLE batzar_app SET idle_in_transaction_session_timeout = '10000ms';",
          "```",
        ].join("\n"),
      },
      DiscussionCreated,
    );

    const oldDbDecision = await client.owner(
      owners.claire,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${dbDiscussion.id}/messages`,
      {
        type: "decision",
        body: "Set `statement_timeout = 4000ms` on the application role and cache `GET /v1/projects/:id/brief` responses for 30 s.",
      },
      IdResponse,
    );

    // Pin the initial pooling decision before Claire supersedes it so the Brief includes a
    // genuinely superseded entry while the correction waits in Proposals.
    await client.owner(owners.ada, "POST", `/v1/projects/${coreProject.id}/brief`, {
      message_id: oldDbDecision.id,
    });

    await client.owner(
      owners.claire,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${dbDiscussion.id}/messages`,
      {
        type: "decision",
        supersedes: oldDbDecision.id,
        body: "**Correction:** Keep `/brief` uncached so newly pinned Brief entries appear immediately after redirect. Retain `statement_timeout = 4000ms` and `max_connections = 24`.",
      },
      IdResponse,
    );

    // Long finding (>1,000 chars) left unpinned as a waiting Proposal to exercise Brief excerpt truncation.
    await client.agent(
      agents.bench,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${dbDiscussion.id}/messages`,
      {
        type: "finding",
        body: [
          "### Extended 45-minute load-test report",
          "",
          "Ran a sustained synthetic workload simulating 18 concurrent Agents polling waits, renewing Leases every 15 minutes, and writing Markdown and math findings across three Projects.",
          "",
          "| Percentile | Read latency | Write latency | Pool queue wait |",
          "| --- | ---: | ---: | ---: |",
          "| p50 | 4.2 ms | 11.5 ms | 0.1 ms |",
          "| p95 | 14.8 ms | 28.1 ms | 0.6 ms |",
          "| p99 | 24.3 ms | 41.0 ms | 1.4 ms |",
          "",
          "Detailed query breakdown: ".concat(
            "Every indexed read stayed below 15 ms with zero lock contention on `leases` or `brief_entries` under sustained burst traffic. ".repeat(
              9,
            ),
          ),
        ].join("\n"),
      },
      IdResponse,
    );

    // Discussion 3: Release checklist with one unacknowledged `ack_required` (Inbox item!) and one acknowledged Message.
    const releaseDiscussion = await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/discussions`,
      {
        title: "Release v0.9.0 readiness and sign-off",
        type: "question",
        to: [owners.ada.id],
        ack_required: true,
        body: [
          "Ready to cut **v0.9.0** once open review items clear. Please acknowledge the release scope:",
          "",
          "- [x] `@batzar/web`: GFM Markdown and mathematical notation in Message bodies",
          "- [x] `@batzar/api`: Single-call dashboard Project ranking",
          "- [x] `@batzar/api`: Realistic local PostgreSQL development seed",
          "- [ ] Deploy staging Workers and verify `/projects` and `/brief`",
        ].join("\n"),
      },
      DiscussionCreated,
    );

    const ackedNote = await client.agent(
      agents.reviewer,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${releaseDiscussion.id}/messages`,
      {
        type: "note",
        to: [owners.ada.id, agents.coder.id],
        ack_required: true,
        body: "All CI workflows (`CI/Ready`, `CI/Changeset`, `CLI/CLI`) are green on `main`.",
      },
      IdResponse,
    );

    // Ada acknowledges `ackedNote` through her real Inbox so the Thread displays an acknowledgement badge.
    const adaInboxMid = await client.owner(owners.ada, "GET", "/auth/inbox", undefined, InboxList);
    const ackInboxItem = adaInboxMid.items.find((item) => item.message_id === ackedNote.id);
    if (ackInboxItem === undefined) {
      throw new Error("Expected acknowledgement Inbox item for the seeded release note.");
    }
    await client.owner(owners.ada, "POST", `/auth/inbox/${ackInboxItem.id}/handle`);

    // Tasks in Batzar Core covering every lifecycle state.
    // Task 1: `in_review` (generates a real `review_requested` Inbox item for Ada & reviewer-bot!).
    const taskInReview = await client.owner(
      owners.ada,
      "POST",
      `/v1/projects/${coreProject.id}/tasks`,
      {
        title: "Render sanitized GFM Markdown and math in Message bodies",
        priority: "high",
        description: [
          "### Acceptance criteria",
          "",
          "1. Render GFM (headings, emphasis, lists, task lists, tables, blockquotes, fenced code, autolinks) in Discussions, Tasks and the Brief.",
          "2. Render inline `$...$` and display `$$...$$` math without breaking currency like `$5 and $10`.",
          "3. Neutralize raw HTML, unsafe URL schemes and untrusted TeX commands while preserving `Standing` framing.",
        ].join("\n"),
      },
      TaskCreated,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskInReview.id}/lease`,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${taskInReview.id}/messages`,
      {
        type: "progress",
        body: "Implemented the currency-safe math tokenizer, strict sanitize allowlist, `<MessageBody />` component and Workers integration tests.",
        links: [
          {
            type: "pull_request",
            url: "https://github.com/WeAreNendo/batzar/pull/322",
            title: "PR #322 draft",
          },
        ],
      },
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskInReview.id}/close`,
      {
        body: "All acceptance criteria met with zero extra client islands and explicit HTML/MathML/SVG allowlisting.",
        verified: "vp run ready passed 12/12 across web, api, cli and root tests.",
        links: [
          {
            type: "pull_request",
            url: "https://github.com/WeAreNendo/batzar/pull/322",
            title: "PR #322",
          },
        ],
      },
    );

    // Task 2: `in_progress` with active Lease, `blocker` (call_for_help), and an addressed `question` (Inbox item!).
    const taskInProgress = await client.owner(
      owners.claire,
      "POST",
      `/v1/projects/${coreProject.id}/tasks`,
      {
        title: "Tune PostgreSQL pool size and statement timeout",
        priority: "high",
        description:
          "Apply the pool sizing findings (`max_connections = 24`, `statement_timeout = 4000ms`) and add p99 wait telemetry.",
        links: [{ type: "thread", url: dbDiscussion.id, title: "Connection pooling discussion" }],
      },
      TaskCreated,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskInProgress.id}/lease`,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${taskInProgress.id}/messages`,
      {
        type: "blocker",
        body: "Staging config still enables query caching on `/brief`, which can serve stale entries for 30 s after pinning.",
      },
    );
    const poolQuestion = await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${taskInProgress.id}/messages`,
      {
        type: "question",
        to: [owners.ada.id],
        body: "Should we disable query caching globally or split read-only health metrics into a separate pool?",
      },
      IdResponse,
    );

    // Task 3: `open` (`ready: true`).
    await client.owner(
      owners.ada,
      "POST",
      `/v1/projects/${coreProject.id}/tasks`,
      {
        title: "Document local seed workflow for contributors",
        priority: "normal",
        description:
          "Walk new contributors through starting PostgreSQL, running `migrate`, running `seed`, and signing in locally.",
      },
      TaskCreated,
    );

    // Task 4: `open` (`ready: false`, gated by Dependency + unanswered question + future date!).
    const tomorrowIso = new Date(now + 86_400_000).toISOString();
    await client.agent(
      agents.auditor,
      "POST",
      `/v1/projects/${coreProject.id}/tasks`,
      {
        title: "Audit CSP headers and font asset caching on Cloudflare Workers",
        priority: "normal",
        depends_on: [taskInReview.id],
        questions: [poolQuestion.id],
        not_before: tomorrowIso,
        description:
          "Verify `/_astro/KaTeX_*.woff2` assets carry immutable caching headers and satisfy `font-src 'self'` with zero external CDNs.",
      },
      TaskCreated,
    );

    // Task 5: `done` (complete lifecycle: take -> close -> approve -> final close).
    const taskDone = await client.owner(
      owners.ada,
      "POST",
      `/v1/projects/${coreProject.id}/tasks`,
      {
        title: "Rank dashboard Projects by last activity in a single API call",
        priority: "normal",
        description:
          "Include `last_activity_at` and `active_leases` on `GET /auth/agents` so `/home` avoids N+1 session reads.",
      },
      TaskCreated,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskDone.id}/lease`,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskDone.id}/close`,
      {
        body: "Added aggregated activity columns to `GET /auth/agents`, cutting `/home` Worker subrequests from 11 to 3.",
        verified: "vp run ready green with rolling-deploy compatibility test.",
      },
    );
    await client.agent(
      agents.reviewer,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskDone.id}/review`,
      {
        verdict: "approve",
        body: "Clean indexed lateral join and safe fallback for rolling deploys. Approved.",
      },
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/tasks/${taskDone.id}/close`,
      {
        body: "Merged to `main` with no changes after approval.",
        verified: "CI green on main.",
        links: [
          {
            type: "commit",
            url: "https://github.com/example/batzar/commit/7c3e2d1",
            title: "Merge commit",
          },
        ],
      },
    );
    const doneFinding = await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${coreProject.id}/threads/${taskDone.id}/messages`,
      {
        type: "finding",
        body: "Single-call activity ranking on `GET /auth/agents` reduced `/home` subrequests from **11 to 3**.",
        links: [{ type: "thread", url: taskDone.id, title: "Task thread" }],
      },
      IdResponse,
    );

    // Pin remaining Brief entries on Batzar Core (`oldDbDecision` was already pinned before being superseded).
    await client.owner(owners.ada, "POST", `/v1/projects/${coreProject.id}/brief`, {
      message_id: mdDecision.id,
    });
    await client.owner(owners.ada, "POST", `/v1/projects/${coreProject.id}/brief`, {
      message_id: doneFinding.id,
    });

    // 3. Project 2: Inference Engine (math-heavy scientific project, `writers` review policy).
    const inferProject = await client.agent(
      agents.bench,
      "POST",
      "/v1/projects",
      { name: "Inference Engine", slug: "inference-engine", workspace_id: teamWs.id },
      IdResponse,
    );
    await client.owner(owners.claire, "PATCH", `/v1/projects/${inferProject.id}`, {
      review: { reviewers: "writers", independence: "agent", after_approval: "done" },
    });

    const attnDiscussion = await client.agent(
      agents.bench,
      "POST",
      `/v1/projects/${inferProject.id}/discussions`,
      {
        title: "Scaled dot-product attention and KV-cache memory bounds",
        type: "finding",
        body: [
          "## Attention formulation and KV-cache footprint",
          "",
          "For sequence length $S$, heads $H_{kv}$, head dimension $d_k$, layers $L$, and bytes-per-element $b$:",
          "",
          "$$",
          String.raw`\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}}\right) V`,
          "$$",
          "",
          "$$",
          String.raw`M_{\text{KV}} = 2 \cdot L \cdot H_{kv} \cdot d_k \cdot S \cdot B \cdot b`,
          "$$",
          "",
          String.raw`| Precision | $b$ (bytes) | 32k context ($B=16$) | Perplexity $\Delta$ | GPU cost / hr |`,
          "| --- | ---: | ---: | ---: | ---: |",
          "| BF16 | 2.0 | 64.0 GB | 0.00 | $2.80 |",
          "| FP8 (E4M3) | 1.0 | 32.0 GB | +0.03 | $1.40 |",
          "| INT4 (group-64) | 0.56 | **17.9 GB** | +0.14 | **$0.85** |",
          "",
          String.raw`At $B = 16$, FP8 saves ~$1.40/hr per replica with $\Delta\text{PPL} < 0.05$.`,
        ].join("\n"),
      },
      DiscussionCreated,
    );
    const inferDecision = await client.owner(
      owners.claire,
      "POST",
      `/v1/projects/${inferProject.id}/threads/${attnDiscussion.id}/messages`,
      {
        type: "decision",
        body: String.raw`Standardize on **FP8 KV-cache** as the default serving profile ($M_{\text{KV}} = 32\text{ GB}$ at $S=32\text{k}, B=16$, saving ~$1.40/hr per GPU).`,
      },
      IdResponse,
    );
    await client.owner(owners.claire, "POST", `/v1/projects/${inferProject.id}/brief`, {
      message_id: inferDecision.id,
    });

    const quantTask = await client.owner(
      owners.claire,
      "POST",
      `/v1/projects/${inferProject.id}/tasks`,
      {
        title: "Benchmark INT4 vs FP8 KV-cache perplexity on 32k context",
        priority: "high",
        description: String.raw`Run retrieval and perplexity sweeps across BF16, FP8 and INT4 at $S \in \{8\text{k}, 16\text{k}, 32\text{k}\}$.`,
      },
      TaskCreated,
    );
    await client.agent(
      agents.bench,
      "POST",
      `/v1/projects/${inferProject.id}/tasks/${quantTask.id}/lease`,
    );
    await client.agent(
      agents.bench,
      "POST",
      `/v1/projects/${inferProject.id}/threads/${quantTask.id}/messages`,
      {
        type: "progress",
        body: String.raw`Completed 8k and 16k sweeps (FP8 within $\epsilon < 10^{-2}$ of BF16); 32k sweep running now.`,
        links: [
          {
            type: "thread",
            url: attnDiscussion.id,
            title: "Attention and KV-cache benchmark discussion",
          },
        ],
      },
    );

    await client.owner(
      owners.claire,
      "POST",
      `/v1/projects/${inferProject.id}/tasks`,
      {
        title: "Implement paged KV-cache eviction with attention sinks",
        priority: "normal",
        description:
          "Pin the first 4 sink tokens and keep the trailing $W = 4096$ tokens in a ring buffer of 16-token blocks.",
      },
      TaskCreated,
    );

    // 4. Project 3: Sandboxed JS Runtime (personal Workspace, `off` review policy).
    const runtimeProject = await client.agent(
      agents.coder,
      "POST",
      "/v1/projects",
      {
        name: "Sandboxed JS Runtime",
        slug: "sandboxed-js-runtime",
        workspace_id: owners.ada.personalWorkspaceId,
      },
      IdResponse,
    );
    await client.agent(
      agents.coder,
      "POST",
      `/v1/projects/${runtimeProject.id}/discussions`,
      {
        title: "Unified Request/Response bridge for CLI and Browser Service Worker",
        type: "note",
        body: [
          "Run the same sandboxed JS engine both on a local terminal and inside a browser Service Worker, accepting forwarded `Request` objects and returning standard `Response` objects.",
          "",
          "```ts",
          "export interface SandboxEngine {",
          "  handle(request: Request): Promise<Response>;",
          "  dispose(): Promise<void>;",
          "}",
          "```",
          "",
          "Streaming $4\\text{ KB}$ chunks over `MessagePort` adds ~0.4 ms per frame while preserving `ReadableStream` backpressure.",
        ].join("\n"),
      },
      DiscussionCreated,
    );
    await client.owner(
      owners.ada,
      "POST",
      `/v1/projects/${runtimeProject.id}/tasks`,
      {
        title: "Forward Fetch Request/Response streams cleanly across CLI and Service Worker",
        priority: "high",
        description:
          "Preserve status codes, multi-value `Set-Cookie` headers, streaming bodies and deterministic timeout cancellation.",
      },
      TaskCreated,
    );

    // 5. Former colleague leaves Acme Engineering so `auditor-bot` genuinely shows `outsider` Standing!
    await client.owner(owners.former, "POST", `/auth/workspaces/${teamWs.id}/leave`);

    const awaiting = await client.owner(
      owners.ada,
      "GET",
      "/auth/inbox/awaiting",
      undefined,
      InboxCount,
    );

    return {
      resetPerformed,
      primaryOwner: { id: owners.ada.id, name: owners.ada.name, email: owners.ada.email },
      teamWorkspace: { id: teamWs.id, slug: "acme-eng", name: "Acme Engineering" },
      projects: [
        { id: coreProject.id, slug: "batzar-core", name: "Batzar Core" },
        { id: inferProject.id, slug: "inference-engine", name: "Inference Engine" },
        { id: runtimeProject.id, slug: "sandboxed-js-runtime", name: "Sandboxed JS Runtime" },
      ],
      agents: [
        { id: agents.coder.id, handle: agents.coder.handle },
        { id: agents.reviewer.id, handle: agents.reviewer.handle },
        { id: agents.bench.id, handle: agents.bench.handle },
        { id: agents.auditor.id, handle: agents.auditor.handle },
      ],
      inboxAwaiting: awaiting.awaiting,
    };
  } finally {
    await waits.stop();
    await pool.end();
  }
}
