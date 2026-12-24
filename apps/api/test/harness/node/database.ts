import { randomBytes } from "node:crypto";
import pg from "pg";
import { z } from "zod";

// The databases of the tests on the server: one template, migrated once per run of the tests,
// and one database per test file, copied from it (ADR-0022). PostgreSQL is the one that
// BATZAR_TEST_DATABASE_URL names, through its maintenance database: CI starts it as a service,
// and on a computer it is any PostgreSQL that accepts `CREATE DATABASE` from that role.

/** The variable of the environment that names the PostgreSQL of the tests. */
export const testDatabaseVariable = "BATZAR_TEST_DATABASE_URL";

/** The URL of the PostgreSQL of the tests, at its maintenance database, if one is configured. */
export function testDatabaseUrl(): string | undefined {
  const url = process.env[testDatabaseVariable];
  return url === undefined || url === "" ? undefined : url;
}

/** The URL of `database` on the PostgreSQL of the tests. */
export function databaseUrl(database: string): string {
  const url = new URL(requireTestDatabaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

function requireTestDatabaseUrl(): string {
  const url = testDatabaseUrl();
  if (url === undefined) {
    throw new Error(`${testDatabaseVariable} names no PostgreSQL for the tests on the server.`);
  }
  return url;
}

/**
 * A name for a database of this run, with the second it is named at, from which a later run knows
 * its age: lower case, so that PostgreSQL keeps it as it is.
 */
export function databaseName(purpose: "template" | "file", at = Date.now()): string {
  return `batzar_${purpose}_${Math.floor(at / 1000)}_${randomBytes(6).toString("hex")}`;
}

/** How old a database is before a run takes it for abandoned: far longer than a run lasts. */
const abandonedAfterMs = 60 * 60 * 1000;

/** PostgreSQL's code for a database that cannot be dropped, since someone is connected to it. */
const objectInUse = "55006";

/** PostgreSQL's code for a connection that an administrator ended, as `DROP DATABASE … WITH (FORCE)` does. */
const terminated = "57P01";

/**
 * What a pool or a client of the tests does with an error that reaches it outside a query: a
 * connection that dropping its database ended is expected, since the harness drops each test
 * file's database once it is done (#374); any other error is thrown, as it would be with no
 * listener, and fails the run.
 */
export function ignoreTermination(error: Error): void {
  if (!("code" in error) || error.code !== terminated) {
    throw error;
  }
}

/**
 * A pool of the tests: a pool with no `error` listener turns the 57P01 that ends its idle
 * connections, when the harness drops the database, into an uncaught exception that fails the run
 * (#374). Every test opens its pools with it.
 */
export function harnessPool(config: pg.PoolConfig): pg.Pool {
  const pool = new pg.Pool(config);
  pool.on("error", ignoreTermination);
  return pool;
}

/** Runs `work` with a connection to the maintenance database. */
export async function asAdministrator<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requireTestDatabaseUrl() });
  client.on("error", ignoreTermination);
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Makes `database` as a copy of `template`. */
export function copyDatabase(template: string, database: string): Promise<void> {
  return asAdministrator(async (client) => {
    await client.query(
      `CREATE DATABASE ${pg.escapeIdentifier(database)} TEMPLATE ${pg.escapeIdentifier(template)}`,
    );
  });
}

/** Drops `database`, ending the connections still open to it. */
export function dropDatabase(database: string): Promise<void> {
  return asAdministrator(async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(database)} WITH (FORCE)`);
  });
}

/**
 * Drops the databases that runs killed midway left behind (#361): those named over an hour ago that
 * nobody is connected to. Several worktrees share one PostgreSQL, so a database that another run may
 * still use stays, and so does one whose name does not tell its age.
 */
export function dropAbandonedDatabases(): Promise<void> {
  return asAdministrator(async (client) => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT datname AS name FROM pg_database
       WHERE datname ~ '^batzar_(template|file)_[0-9]{10}_[0-9a-f]{12}$'
         AND split_part(datname, '_', 3)::bigint < $1
         AND NOT EXISTS (SELECT 1 FROM pg_stat_activity AS a WHERE a.datname = pg_database.datname)`,
      [Math.floor((Date.now() - abandonedAfterMs) / 1000)],
    );
    for (const { name } of rows) {
      try {
        // Without FORCE: one that someone just connected to is in use, and stays.
        await client.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)}`);
      } catch (error) {
        if (z.object({ code: z.string() }).safeParse(error).data?.code !== objectInUse) {
          throw error;
        }
      }
    }
  });
}
