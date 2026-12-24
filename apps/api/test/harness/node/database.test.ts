import pg from "pg";
import { afterEach, describe, expect, test } from "vite-plus/test";
import {
  asAdministrator,
  databaseName,
  databaseUrl,
  dropAbandonedDatabases,
  dropDatabase,
  harnessPool,
  ignoreTermination,
} from "./database.ts";

// What a run does with the databases that earlier ones left behind (#361). Other runs may share this
// PostgreSQL: the tests look at the databases they made only.

const made: Array<string> = [];

afterEach(async () => {
  for (const database of made.splice(0)) {
    await dropDatabase(database);
  }
});

async function create(database: string): Promise<string> {
  made.push(database);
  await asAdministrator((client) =>
    client.query(`CREATE DATABASE ${pg.escapeIdentifier(database)}`),
  );
  return database;
}

/** Those of `databases` that exist. */
async function left(databases: ReadonlyArray<string>): Promise<Array<string>> {
  const { rows } = await asAdministrator((client) =>
    client.query<{ name: string }>(
      "SELECT datname AS name FROM pg_database WHERE datname = ANY($1)",
      [databases],
    ),
  );
  return rows.map(({ name }) => name);
}

describe("the databases that a run killed midway leaves behind", () => {
  test("are dropped by a later run, but for the recent ones and those in use", async () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const template = await create(databaseName("template", twoHoursAgo));
    const file = await create(databaseName("file", twoHoursAgo));
    const recent = await create(databaseName("file"));
    const inUse = await create(databaseName("file", twoHoursAgo));
    const user = new pg.Client({ connectionString: databaseUrl(inUse) });
    await user.connect();

    try {
      await dropAbandonedDatabases();

      const kept = await left([template, file, recent, inUse]);
      expect(new Set(kept)).toEqual(new Set([recent, inUse]));
    } finally {
      await user.end();
    }
  });
});

describe("a pool of the tests", () => {
  test("outlives the drop of its database, which ends its idle connections (#374)", async () => {
    const database = await create(databaseName("file"));
    const pool = harnessPool({ connectionString: databaseUrl(database), max: 1 });
    const lost = new Promise<string | undefined>((resolve) => {
      pool.on("error", (error) => resolve("code" in error ? String(error.code) : undefined));
    });
    await pool.query("SELECT 1");

    // The connection is idle in the pool when the drop ends it, as when a test file is done.
    await dropDatabase(database);

    expect(await lost).toBe("57P01");
    await pool.end();
  });

  test("still throws any other error that reaches it outside a query", () => {
    const refused = Object.assign(new Error("connection refused"), { code: "ECONNREFUSED" });
    expect(() => ignoreTermination(refused)).toThrow(refused);
    const ended = Object.assign(new Error("terminated"), { code: "57P01" });
    expect(() => ignoreTermination(ended)).not.toThrow();
  });
});
