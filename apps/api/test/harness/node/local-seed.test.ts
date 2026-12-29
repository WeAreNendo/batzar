import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { z } from "zod";
import {
  assertLocalDatabaseUrl,
  assertLocalSeedConfig,
  pendingInviteeEmail,
  seedLocalDatabase,
  seedOwners,
} from "../../../scripts/local-seed.ts";
import { newAuthSecret, newSigningKey } from "../../../scripts/signing-key.ts";
import { createApi } from "../../../src/app.ts";
import { cookieName } from "../../../src/owners/cookies.ts";
import { authSecret } from "../../../src/owners/signing.ts";
import { serverBindings } from "../../../src/server/bindings.ts";
import type { ServerConfig } from "../../../src/server/config.ts";
import { migrate } from "../../../src/server/migrations.ts";
import { serverStores } from "../../../src/server/stores.ts";
import { Waits } from "../../../src/server/waits.ts";
import {
  asAdministrator,
  databaseName,
  databaseUrl,
  dropDatabase,
  harnessPool,
} from "./database.ts";

function makeConfig(url: string, overrides?: Partial<ServerConfig["settings"]>): ServerConfig {
  return {
    databaseUrl: url,
    poolSize: 4,
    processes: 1,
    port: 8787,
    host: "127.0.0.1",
    settings: {
      SITE_ORIGIN: "http://localhost:4321",
      API_ORIGIN: "http://localhost:8787",
      EMAIL_DELIVERY: "log",
      EMAIL_DAILY_CAP: "1000",
      TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
      TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
      TOKEN_SIGNING_KEY: newSigningKey(),
      AUTH_SECRET: newAuthSecret(),
      ...overrides,
    },
  };
}

function signCookie(secret: string, token: string): string {
  const mac = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${mac}`);
}

describe("local seed safety guards", () => {
  test("accepts local PostgreSQL URLs and rejects remote, query-overridden or non-postgres URLs", () => {
    expect(() =>
      assertLocalDatabaseUrl("postgres://postgres:postgres@127.0.0.1:55432/postgres"),
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl("postgresql://postgres:postgres@localhost:5432/batzar"),
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl("postgres://postgres:postgres@[::1]:5432/postgres"),
    ).not.toThrow();

    for (const bad of [
      "postgres://user:pass@db.prod.example.com:5432/batzar",
      "postgres://user:pass@10.0.0.5:5432/batzar",
      "postgres://user:pass@127.0.0.1:5432/batzar?host=prod.db.example.com",
      "postgres://user:pass@localhost:5432/batzar?HOST=prod.db.example.com",
      "postgres://user:pass@127.0.0.1:5432/batzar?hostaddr=10.0.0.5",
      "https://localhost:5432/batzar",
      "not-a-url",
    ]) {
      expect(() => assertLocalDatabaseUrl(bad), bad).toThrow(/Refusing to seed/);
    }
  });

  test("rejects email-sending or non-local origin configs", () => {
    const localUrl = "postgres://postgres:postgres@127.0.0.1:55432/postgres";
    expect(() => assertLocalSeedConfig(makeConfig(localUrl))).not.toThrow();
    expect(() => assertLocalSeedConfig(makeConfig(localUrl, { EMAIL_DELIVERY: "send" }))).toThrow(
      /EMAIL_DELIVERY/,
    );
    expect(() =>
      assertLocalSeedConfig(makeConfig(localUrl, { SITE_ORIGIN: "https://batzar.io" })),
    ).toThrow(/SITE_ORIGIN/);
    expect(() =>
      assertLocalSeedConfig(makeConfig(localUrl, { API_ORIGIN: "https://api.batzar.io" })),
    ).toThrow(/API_ORIGIN/);
  });
});

describe("seedLocalDatabase", () => {
  const dbName = databaseName("file");
  let config: ServerConfig;

  beforeAll(async () => {
    await asAdministrator(async (client) => {
      await client.query(`CREATE DATABASE "${dbName}"`);
    });
    config = makeConfig(databaseUrl(dbName));
  });

  afterAll(async () => {
    await dropDatabase(dbName);
  });

  test("seeds realistic domain fixtures readable through the HTTP API and stays idempotent", async () => {
    const first = await seedLocalDatabase({ config });
    expect(first.resetPerformed).toBe(false);
    expect(first.primaryOwner.email).toBe(seedOwners.primary.email);
    expect(first.projects.map((project) => project.slug)).toEqual([
      "batzar-core",
      "inference-engine",
      "sandboxed-js-runtime",
    ]);
    expect(first.agents.map((agent) => agent.handle)).toEqual([
      "coder-bot",
      "reviewer-bot",
      "bench-bot",
      "auditor-bot",
    ]);
    expect(first.inboxAwaiting).toBeGreaterThanOrEqual(3);

    // Re-running on an already-seeded database resets and re-seeds cleanly.
    const second = await seedLocalDatabase({ config });
    expect(second.resetPerformed).toBe(true);
    expect(second.projects).toHaveLength(3);
    expect(second.inboxAwaiting).toBe(first.inboxAwaiting);

    // Inspect the seeded database through the real HTTP API as Ada.
    const pool = harnessPool({ connectionString: config.databaseUrl, max: 2 });
    const waits = new Waits(pool, config.databaseUrl);
    try {
      const tokenRow = await pool.query<{ token: string }>(
        `SELECT s.token FROM owner_sessions s
         JOIN owners o ON o.id = s.owner_id
         WHERE o.email = $1
         LIMIT 1`,
        [seedOwners.primary.email],
      );
      const sessionToken = tokenRow.rows[0]?.token;
      expect(sessionToken).toBeDefined();
      const cookie = `${cookieName(config.settings, "session_token")}=${signCookie(
        authSecret(config.settings),
        sessionToken ?? "",
      )}`;

      const stores = serverStores(pool, waits);
      const env = serverBindings({ ...config.settings, EMAIL_DELIVERY: "capture" }, stores, 1);
      const api = createApi();
      const read = async (path: string) => {
        const res = await api.fetch(
          new Request(`http://localhost:4321${path}`, {
            headers: { cookie, origin: "http://localhost:4321", "cf-connecting-ip": "127.0.0.1" },
          }),
          env,
        );
        expect(res.status, path).toBe(200);
        return res.json();
      };

      // Session + Workspaces (personal + team with Members and pending Invitation).
      const session = z
        .object({ owner: z.object({ email: z.string(), name: z.string() }) })
        .parse(await read("/auth/session"));
      expect(session.owner.email).toBe(seedOwners.primary.email);

      const workspaces = z
        .object({
          workspaces: z.array(
            z.object({
              slug: z.string(),
              personal: z.boolean(),
              members: z.array(z.object({ owner_id: z.string() })),
              invitations: z.array(z.object({ email: z.string().nullable(), status: z.string() })),
            }),
          ),
        })
        .parse(await read("/auth/workspaces"));
      const team = workspaces.workspaces.find((ws) => ws.slug === "acme-eng");
      expect(team).toBeDefined();
      expect(team?.members).toHaveLength(3);
      expect(team?.invitations).toContainEqual({
        email: pendingInviteeEmail,
        status: "pending",
      });

      // Agents & Projects ranked by activity.
      const agentsPage = z
        .object({
          agents: z.array(
            z.object({
              handle: z.string(),
              active_leases: z.number(),
              leases_in: z.array(z.object({ name: z.string(), active_leases: z.number() })),
            }),
          ),
          projects: z.array(z.object({ id: z.string(), slug: z.string() })),
        })
        .parse(await read("/auth/agents"));
      expect(agentsPage.agents.map((a) => a.handle)).toEqual(
        expect.arrayContaining(["coder-bot", "reviewer-bot"]),
      );
      // The Leases of an Agent are told where they are, not where its last Session was (#416).
      expect(agentsPage.agents.find((a) => a.handle === "coder-bot")).toMatchObject({
        active_leases: 2,
        leases_in: [{ name: "Batzar Core", active_leases: 2 }],
      });
      expect(agentsPage.projects.map((p) => p.slug)).toEqual(
        expect.arrayContaining(["batzar-core", "inference-engine", "sandboxed-js-runtime"]),
      );

      // Actionable Inbox items.
      const inbox = z
        .object({ items: z.array(z.object({ kind: z.string(), project_id: z.string() })) })
        .parse(await read("/auth/inbox"));
      expect(inbox.items.map((item) => item.kind)).toEqual(
        expect.arrayContaining(["ack_required", "review_requested", "addressed"]),
      );

      // Batzar Core Tasks cover all lifecycle states + Leases + call_for_help + gates.
      const coreId = second.projects.find((p) => p.slug === "batzar-core")?.id ?? "";
      const tasks = z
        .object({
          items: z.array(
            z.object({
              state: z.string(),
              ready: z.boolean(),
              lease: z.object({ agent_handle: z.string().optional() }).optional(),
              call_for_help: z.object({ message_id: z.string() }).optional(),
              waiting_on: z.array(z.object({ kind: z.string() })).optional(),
            }),
          ),
        })
        .parse(await read(`/v1/projects/${coreId}/tasks`));
      expect(tasks.items.map((t) => t.state)).toEqual(
        expect.arrayContaining(["in_review", "in_progress", "open", "done"]),
      );
      expect(tasks.items.some((t) => t.state === "open" && t.ready)).toBe(true);
      expect(tasks.items.some((t) => t.state === "open" && !t.ready)).toBe(true);
      expect(tasks.items.some((t) => t.call_for_help !== undefined)).toBe(true);
      expect(
        tasks.items.some((t) => (t.waiting_on ?? []).map((w) => w.kind).includes("date")),
      ).toBe(true);

      // Discussions include same_owner, maintainer, same_workspace and outsider Standings, plus an acknowledged Message.
      const threads = z
        .object({ items: z.array(z.object({ id: z.string(), kind: z.string() })) })
        .parse(await read(`/v1/projects/${coreId}/threads`));
      const standings = new Set<string>();
      let foundAcknowledgement = false;
      for (const thread of threads.items.filter((t) => t.kind === "discussion")) {
        const detail = z
          .object({
            items: z.array(
              z.object({
                author_standing: z.string(),
                acknowledged_by: z.array(z.object({ id: z.string() })).optional(),
              }),
            ),
          })
          .parse(await read(`/v1/projects/${coreId}/threads/${thread.id}?fields=acknowledged_by`));
        for (const msg of detail.items) {
          standings.add(msg.author_standing);
          if ((msg.acknowledged_by?.length ?? 0) > 0) {
            foundAcknowledgement = true;
          }
        }
      }
      expect([...standings]).toEqual(
        expect.arrayContaining(["same_owner", "maintainer", "same_workspace", "outsider"]),
      );
      expect(foundAcknowledgement).toBe(true);

      // Brief entries (including a superseded entry) + waiting Proposal exceeding 1,000 characters.
      const brief = z
        .object({
          entries: z.array(z.object({ id: z.string(), superseded_by: z.string().optional() })),
        })
        .parse(await read(`/v1/projects/${coreId}/brief`));
      expect(brief.entries).toHaveLength(3);
      expect(brief.entries.some((entry) => entry.superseded_by !== undefined)).toBe(true);

      const proposals = z
        .object({ items: z.array(z.object({ body: z.string() })) })
        .parse(await read(`/v1/projects/${coreId}/proposals`));
      expect(proposals.items.some((p) => p.body.length > 1000)).toBe(true);

      // Active Sessions are recorded.
      const sessions = z
        .object({ items: z.array(z.object({ agent_handle: z.string().optional() })) })
        .parse(await read(`/v1/projects/${coreId}/sessions`));
      expect(sessions.items.length).toBeGreaterThanOrEqual(2);
    } finally {
      await waits.stop();
      await pool.end();
    }
  });

  test("refuses to overwrite non-seed Owners or leftover non-owner rows unless reset is true", async () => {
    const pool = harnessPool({ connectionString: config.databaseUrl, max: 1 });
    try {
      await migrate(pool);
      const now = new Date();
      await pool.query(
        `INSERT INTO owners (id, name, email, email_verified, created_at, updated_at)
         VALUES ('own_01KBX4ZJ3W8R5Q7N2M6P9T0V99', 'Real User', 'real@example.test', true, $1, $1)`,
        [now],
      );
    } finally {
      await pool.end();
    }

    await expect(seedLocalDatabase({ config })).rejects.toThrow(/--reset/);

    const wiped = await seedLocalDatabase({ config, reset: true });
    expect(wiped.resetPerformed).toBe(true);
    expect(wiped.projects).toHaveLength(3);

    // Even when `owners` is empty, leftover rows in other tables (e.g. `retired_handles`) must refuse without `--reset`.
    const cleanupPool = harnessPool({ connectionString: config.databaseUrl, max: 1 });
    try {
      const { rows } = await cleanupPool.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
      );
      const quoted = rows.map((row) => `"${row.tablename}"`).join(", ");
      await cleanupPool.query(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
      await cleanupPool.query("INSERT INTO retired_handles (handle) VALUES ('coder-bot')");
    } finally {
      await cleanupPool.end();
    }

    await expect(seedLocalDatabase({ config })).rejects.toThrow(/retired_handles/);

    const resetLeftover = await seedLocalDatabase({ config, reset: true });
    expect(resetLeftover.resetPerformed).toBe(true);
    expect(resetLeftover.projects).toHaveLength(3);
  });
});
