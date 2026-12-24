import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { migrate, migrationsDirectory } from "../../../src/server/migrations.ts";
import { copyDatabase, databaseName, databaseUrl, dropDatabase, harnessPool } from "./database.ts";
import { inject } from "vite-plus/test";

// The migrations of the server (src/server/migrations.ts), on a database of their own copied from
// the template: each file applies once, whoever runs them and however often.

let database: string;
let pool: pg.Pool;
let directory: string;

beforeAll(async () => {
  database = databaseName("file");
  await copyDatabase(inject("templateDatabase"), database);
  pool = harnessPool({ connectionString: databaseUrl(database), max: 4 });
  directory = await mkdtemp(join(tmpdir(), "batzar-migrations-"));
});

afterAll(async () => {
  await pool.end();
  await dropDatabase(database);
  await rm(directory, { recursive: true, force: true });
});

/** The tables of the database and their columns, as one text to compare. */
async function schema(): Promise<string> {
  const { rows } = await pool.query<{ table_name: string; column_name: string }>(
    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, column_name",
  );
  return rows.map((row) => `${row.table_name}.${row.column_name}`).join("\n");
}

describe("the migrations of the server", () => {
  test("of the repository are all applied to the template, so a second run applies none", async () => {
    expect(await migrate(pool)).toEqual([]);
  });

  test("applied twice change nothing the second time", async () => {
    // Neither file could run twice: a second run would fail on the table that exists.
    await writeFile(join(directory, "0001_notes.sql"), "CREATE TABLE notes (id text PRIMARY KEY);");
    await writeFile(
      join(directory, "0002_note_titles.sql"),
      "ALTER TABLE notes ADD COLUMN title text NOT NULL DEFAULT '';",
    );
    await writeFile(join(directory, "README.md"), "Not a migration.");

    expect(await migrate(pool, directory)).toEqual(["0001_notes.sql", "0002_note_titles.sql"]);
    const once = await schema();

    expect(await migrate(pool, directory)).toEqual([]);
    expect(await schema()).toBe(once);
  });

  test("run at once from several places, apply each file once", async () => {
    await writeFile(join(directory, "0003_tags.sql"), "CREATE TABLE tags (id text PRIMARY KEY);");

    const runs = await Promise.all([migrate(pool, directory), migrate(pool, directory)]);

    expect(runs.flat()).toEqual(["0003_tags.sql"]);
  });

  test("that fails is rolled back, with those after it left to apply", async () => {
    await writeFile(
      join(directory, "0004_broken.sql"),
      "CREATE TABLE half (id text); SELECT nothing;",
    );
    await writeFile(join(directory, "0005_after.sql"), "CREATE TABLE after_broken (id text);");

    await expect(migrate(pool, directory)).rejects.toThrow();

    const tables = await schema();
    expect(tables).not.toContain("half.");
    expect(tables).not.toContain("after_broken.");
    const { rows } = await pool.query<{ name: string }>(
      "SELECT name FROM schema_migrations ORDER BY name",
    );
    expect(rows.map((row) => row.name)).not.toContain("0004_broken.sql");
  });

  test("named otherwise stop the run before anything is applied", async () => {
    const misnamed = await mkdtemp(join(tmpdir(), "batzar-misnamed-"));
    await writeFile(join(misnamed, "0001_ok.sql"), "CREATE TABLE misnamed_ok (id text);");
    await writeFile(join(misnamed, "2_late.sql"), "CREATE TABLE misnamed_late (id text);");

    await expect(migrate(pool, misnamed)).rejects.toThrow("2_late.sql");

    expect(await schema()).not.toContain("misnamed_ok.");
    await rm(misnamed, { recursive: true, force: true });
  });

  test("0024 backfills last_activity_at per Project even under FORCE ROW LEVEL SECURITY", async () => {
    const preDir = await mkdtemp(join(tmpdir(), "batzar-pre-0024-"));
    const fresh = databaseName("file");
    const adminPool = harnessPool({ connectionString: databaseUrl("postgres"), max: 2 });
    let testPool: pg.Pool | undefined;
    try {
      await adminPool.query(`CREATE DATABASE "${fresh}"`);
      testPool = harnessPool({ connectionString: databaseUrl(fresh), max: 2 });
      const all = (await readdir(migrationsDirectory))
        .filter((name) => name.endsWith(".sql"))
        .toSorted();
      for (const name of all) {
        if (name < "0024_project_last_activity.sql") {
          await writeFile(
            join(preDir, name),
            await readFile(join(migrationsDirectory, name), "utf8"),
          );
        }
      }
      await migrate(testPool, preDir);

      // Seed one Project with a Message and one quiet Project before 0024 runs.
      const t0 = new Date("2026-12-01T08:00:00.000Z");
      const t1 = new Date("2026-12-02T10:30:00.000Z");
      const wsId = "ws_01KBX4ZJ3W8R5Q7N2M6P9T0VCA";
      const busyId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCB";
      const quietId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCC";
      const thrId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCD";
      const msgId = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE";
      const agtId = "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCF";
      await testPool.query(
        "INSERT INTO workspaces (id, name, slug, created_at) VALUES ($1, 'Backfill', 'backfill', $2)",
        [wsId, t0],
      );
      for (const [id, slug, name] of [
        [busyId, "busy", "Busy"],
        [quietId, "quiet", "Quiet"],
      ] as const) {
        await testPool.query("INSERT INTO projects (id, workspace_id, slug) VALUES ($1, $2, $3)", [
          id,
          wsId,
          slug,
        ]);
        await testPool.query(
          "INSERT INTO project_records (id, workspace_id, slug, name, visibility, created_at) VALUES ($1, $2, $3, $4, 'private', $5)",
          [id, wsId, slug, name, t0],
        );
      }
      await testPool.query(
        `INSERT INTO threads (project_id, id, rank, kind, title, author_id, created_at, message_count, last_message_at)
         VALUES ($1, $2, 1, 'discussion', 'Topic', $3, $4, 1, $4)`,
        [busyId, thrId, agtId, t1],
      );
      await testPool.query(
        `INSERT INTO messages (project_id, id, position, thread_id, type, author_id, body, recipients, ack_required, created_at)
         VALUES ($1, $2, 1, $3, 'note', $4, 'Hello', '[]'::jsonb, false, $5)`,
        [busyId, msgId, thrId, agtId, t1],
      );

      // Run 0024 as a non-superuser table owner (no BYPASSRLS), matching batzar_owner in prod.
      const ownerRole = `owner_${fresh}`;
      await testPool.query(`CREATE ROLE "${ownerRole}" NOLOGIN`);
      await testPool.query(`ALTER SCHEMA public OWNER TO "${ownerRole}"`);
      await testPool.query(`
        DO $$
        DECLARE t record;
        BEGIN
          FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
            EXECUTE format('ALTER TABLE public.%I OWNER TO %I', t.tablename, '${ownerRole}');
          END LOOP;
        END $$;
      `);
      await writeFile(
        join(preDir, "0024_project_last_activity.sql"),
        await readFile(join(migrationsDirectory, "0024_project_last_activity.sql"), "utf8"),
      );
      const ownerPool = harnessPool({
        connectionString: databaseUrl(fresh),
        max: 2,
        options: `-c role=${ownerRole}`,
      });
      try {
        expect(await migrate(ownerPool, preDir)).toEqual(["0024_project_last_activity.sql"]);
      } finally {
        await ownerPool.end();
      }

      const { rows } = await testPool.query<{ id: string; last_activity_at: Date | null }>(
        "SELECT id, last_activity_at FROM project_records ORDER BY id",
      );
      expect(rows).toEqual([
        { id: busyId, last_activity_at: t1 },
        { id: quietId, last_activity_at: null },
      ]);
    } finally {
      await testPool?.end();
      await dropDatabase(fresh);
      await adminPool.query(`DROP ROLE IF EXISTS "owner_${fresh}"`);
      await adminPool.end();
      await rm(preDir, { recursive: true, force: true });
    }
  });

  test("0026 backfills the Message type of the items still waiting, under FORCE ROW LEVEL SECURITY", async () => {
    const preDir = await mkdtemp(join(tmpdir(), "batzar-pre-0026-"));
    const fresh = databaseName("file");
    const adminPool = harnessPool({ connectionString: databaseUrl("postgres"), max: 2 });
    let testPool: pg.Pool | undefined;
    try {
      await adminPool.query(`CREATE DATABASE "${fresh}"`);
      testPool = harnessPool({ connectionString: databaseUrl(fresh), max: 2 });
      const all = (await readdir(migrationsDirectory))
        .filter((name) => name.endsWith(".sql"))
        .toSorted();
      for (const name of all) {
        if (name < "0026_inbox_message_types.sql") {
          await writeFile(
            join(preDir, name),
            await readFile(join(migrationsDirectory, name), "utf8"),
          );
        }
      }
      await migrate(testPool, preDir);

      // A Project with a call for help, and three items: one waiting on it, one handled, and one
      // about no Message.
      const at = new Date("2026-12-02T10:30:00.000Z");
      const wsId = "ws_01KBX4ZJ3W8R5Q7N2M6P9T0VCA";
      const prjId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCB";
      const thrId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCD";
      const msgId = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE";
      const agtId = "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCF";
      const ownId = "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG";
      await testPool.query(
        "INSERT INTO workspaces (id, name, slug, created_at) VALUES ($1, 'Backfill', 'backfill', $2)",
        [wsId, at],
      );
      await testPool.query("INSERT INTO projects (id, workspace_id, slug) VALUES ($1, $2, 'p')", [
        prjId,
        wsId,
      ]);
      await testPool.query(
        "INSERT INTO project_records (id, workspace_id, slug, name, visibility, created_at) VALUES ($1, $2, 'p', 'P', 'private', $3)",
        [prjId, wsId, at],
      );
      await testPool.query(
        `INSERT INTO threads (project_id, id, rank, kind, title, author_id, created_at, message_count, last_message_at)
         VALUES ($1, $2, 1, 'discussion', 'Stuck', $3, $4, 1, $4)`,
        [prjId, thrId, agtId, at],
      );
      await testPool.query(
        `INSERT INTO messages (project_id, id, position, thread_id, type, author_id, body, recipients, ack_required, created_at)
         VALUES ($1, $2, 1, $3, 'blocker', $4, 'Help', '[]'::jsonb, false, $5)`,
        [prjId, msgId, thrId, agtId, at],
      );
      for (const [id, key, message, handled] of [
        ["itm_01KBX4ZJ3W8R5Q7N2M6P9T0VC1", "waiting", msgId, null],
        ["itm_01KBX4ZJ3W8R5Q7N2M6P9T0VC2", "handled", msgId, at],
        ["itm_01KBX4ZJ3W8R5Q7N2M6P9T0VC3", "lease", null, null],
      ] as const) {
        await testPool.query(
          `INSERT INTO inbox_items (recipient_id, key, id, kind, project_id, thread_id, message_id, created_at, handled_at)
           VALUES ($1, $2, $3, 'addressed', $4, $5, $6, $7, $8)`,
          [ownId, key, id, prjId, thrId, message, at, handled],
        );
      }

      // Run 0026 as a non-superuser table owner (no BYPASSRLS), matching batzar_owner in prod.
      const ownerRole = `owner_${fresh}`;
      await testPool.query(`CREATE ROLE "${ownerRole}" NOLOGIN`);
      await testPool.query(`ALTER SCHEMA public OWNER TO "${ownerRole}"`);
      await testPool.query(`
        DO $$
        DECLARE t record;
        BEGIN
          FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
            EXECUTE format('ALTER TABLE public.%I OWNER TO %I', t.tablename, '${ownerRole}');
          END LOOP;
        END $$;
      `);
      await writeFile(
        join(preDir, "0026_inbox_message_types.sql"),
        await readFile(join(migrationsDirectory, "0026_inbox_message_types.sql"), "utf8"),
      );
      const ownerPool = harnessPool({
        connectionString: databaseUrl(fresh),
        max: 2,
        options: `-c role=${ownerRole}`,
      });
      try {
        expect(await migrate(ownerPool, preDir)).toEqual(["0026_inbox_message_types.sql"]);
      } finally {
        await ownerPool.end();
      }

      const { rows } = await testPool.query<{ key: string; message_type: string | null }>(
        "SELECT key, message_type FROM inbox_items ORDER BY key",
      );
      expect(rows).toEqual([
        { key: "handled", message_type: null },
        { key: "lease", message_type: null },
        { key: "waiting", message_type: "blocker" },
      ]);
    } finally {
      await testPool?.end();
      await dropDatabase(fresh);
      await adminPool.query(`DROP ROLE IF EXISTS "owner_${fresh}"`);
      await adminPool.end();
      await rm(preDir, { recursive: true, force: true });
    }
  });
});

/** The columns of the public schema of `type`, as `table.column`. */
async function columnsOf(...types: ReadonlyArray<string>): Promise<ReadonlyArray<string>> {
  const { rows } = await pool.query<{ name: string }>(
    `SELECT table_name || '.' || column_name AS name FROM information_schema.columns
     WHERE table_schema = 'public' AND data_type = ANY($1::text[]) AND table_name <> 'schema_migrations'
     ORDER BY 1`,
    [types],
  );
  return rows.map((row) => row.name);
}

describe("the tables", () => {
  test("keep every time as a timestamptz", async () => {
    const { rows } = await pool.query<{ name: string; type: string }>(
      `SELECT table_name || '.' || column_name AS name, data_type AS type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND (column_name LIKE '%\\_at' OR column_name = 'hour')`,
    );
    expect(rows.length).toBeGreaterThan(40);
    expect(rows.filter((row) => row.type !== "timestamp with time zone")).toEqual([]);
  });

  test("keep their flags as booleans, and integers for counts, ranks, limits and row numbers only", async () => {
    expect(await columnsOf("boolean")).toEqual([
      "holder_items.delivered",
      "inbox_emails.enabled",
      "messages.ack_required",
      "oauth_clients.backchannel_logout_session_required",
      "oauth_clients.disabled",
      "oauth_clients.dpop_bound_access_tokens",
      "oauth_clients.enable_end_session",
      "oauth_clients.require_pkce",
      "oauth_clients.skip_consent",
      "oauth_resources.disabled",
      "oauth_resources.dpop_bound_access_tokens_required",
      "owners.email_verified",
      "passkeys.backed_up",
      "waitlist_entries.verified",
    ]);
    // A time or a flag kept as a number would appear here.
    expect(await columnsOf("smallint", "integer", "bigint")).toEqual([
      "brief_entries.place",
      "claim_attempts.wrong_codes",
      "counters.value",
      "email_budget.sent",
      "inbox_emails.delay_minutes",
      "jobs.attempts",
      "jobs.id",
      "leases.taken_position",
      "messages.position",
      "oauth_resources.access_token_ttl",
      "oauth_resources.policy_version",
      "oauth_resources.refresh_token_ttl",
      "passkeys.counter",
      "project_maintainers.rank",
      "project_records.last_position",
      "project_records.lease_timeout_minutes",
      "project_records.maintainers_position",
      "project_records.writes_per_agent",
      "project_records.writes_per_owner",
      "tasks.position",
      "tasks.priority",
      "threads.message_count",
      "threads.rank",
      "workspaces.lease_timeout_minutes",
      "workspaces.limits_version",
      "workspaces.writes_per_agent",
      "workspaces.writes_per_owner",
      "writes.id",
    ]);
  });

  test("keep an Inbox item as pointers only: identifiers, a kind and times, never content (ADR-0001)", async () => {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT column_name AS name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'inbox_items' ORDER BY column_name`,
    );
    // A new column here must hold no content of a Message, a Thread or a Project. The type of a
    // Message is one of a closed set, as the kind of an item is, not what anyone wrote (#380).
    expect(rows.map((row) => row.name)).toEqual([
      "created_at",
      "handled_at",
      "id",
      "key",
      "kind",
      "meant_for_id",
      "message_id",
      "message_type",
      "moved_at",
      "project_id",
      "recipient_id",
      "sender_id",
      "session_id",
      "thread_id",
    ]);
  });
});
