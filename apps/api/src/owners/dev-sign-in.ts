import { randomBytes } from "node:crypto";
import { z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Api, ApiEnv } from "../app.ts";
import type { Env } from "../env.ts";
import { routeNotFound } from "../errors.ts";
import { readJson } from "../identity/claim-page.ts";
import { newId } from "../ids.ts";
import { siteOrigin } from "./auth.ts";
import { cookieName } from "./cookies.ts";
import { sessionLifetimeSeconds } from "./policy.ts";
import { endPreviousSession } from "./routes.ts";
import { authSecret, signCookieValue } from "./signing.ts";
import { ensurePersonalWorkspace } from "./workspaces.ts";

/**
 * Strictly local-only one-click Owner sign-in for development (issue #325), outside `/v1` and the
 * OpenAPI document. Disabled everywhere unless ALL guards hold:
 *
 * - `LOCAL_DEV_SIGN_IN === "true"` (never copied into deployed bundles by `server-bundle.ts`);
 * - `EMAIL_DELIVERY !== "send"`;
 * - `SITE_ORIGIN` and `API_ORIGIN` point strictly to loopback (`localhost`, `127.0.0.1`, `::1`).
 *
 * Never creates accounts and never bypasses the Waitlist: it signs in existing local Owners only.
 */
type DevSignInContext = Context<ApiEnv>;

const localHostnames = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const maxLocalOwners = 20;

const DevSignInRequest = z.object({
  email: z.email().max(254),
});

/** True inside the bundled production server (`dist/server`), where local dev sign-in is disabled. */
export function isServerBundle(): boolean {
  return process.env.BATZAR_SERVER_BUNDLE === "true";
}

/** Whether `hostname` names the local loopback interface. */
export function isLocalHost(hostname: string): boolean {
  return localHostnames.has(hostname.toLowerCase());
}

/** Whether `origin` is a valid HTTP(S) URL whose host is loopback. */
export function isLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") && isLocalHost(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Whether `databaseUrl` is a PostgreSQL URI pointing strictly to loopback with no `host` or
 * `hostaddr` query overrides (which `pg-connection-string` would honor over the authority host).
 */
export function isLocalDatabaseUrl(databaseUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return false;
  }
  if (!isLocalHost(parsed.hostname)) {
    return false;
  }
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower === "host" || lower === "hostaddr") {
      return false;
    }
  }
  return true;
}

/** Whether strictly local-only development sign-in is active for this process. */
export function isLocalDevSignInEnabled(
  env: Pick<Env, "LOCAL_DEV_SIGN_IN" | "EMAIL_DELIVERY" | "SITE_ORIGIN" | "API_ORIGIN">,
): boolean {
  return (
    !isServerBundle() &&
    env.LOCAL_DEV_SIGN_IN === "true" &&
    env.EMAIL_DELIVERY !== "send" &&
    isLocalOrigin(env.SITE_ORIGIN) &&
    isLocalOrigin(env.API_ORIGIN)
  );
}

/** Local Owners offered by the development sign-in switcher, oldest first. */
export function localDevOwners(env: Pick<Env, "STORES">) {
  return env.STORES.accounts.owners.listLocal(maxLocalOwners);
}

function failure(
  c: DevSignInContext,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  hint: string,
) {
  c.header("Cache-Control", "no-store");
  return c.json({ code, message, hint }, status);
}

export function registerDevSignIn(api: Api): void {
  api.get("/auth/dev/owners", async (c) => {
    if (!isLocalDevSignInEnabled(c.env)) {
      return c.json(routeNotFound("GET"), 404);
    }
    const owners = await localDevOwners(c.env);
    c.header("Cache-Control", "no-store");
    return c.json({ owners });
  });

  api.post("/auth/dev/sign-in", async (c) => {
    if (!isLocalDevSignInEnabled(c.env)) {
      return c.json(routeNotFound("POST"), 404);
    }
    if (c.req.header("origin") !== siteOrigin(c.env)) {
      return failure(
        c,
        403,
        "forbidden_origin",
        "This operation answers the website only.",
        "Sign in from the website's sign-in page.",
      );
    }
    const parsed = await readJson(c, DevSignInRequest);
    if (parsed === undefined) {
      return failure(
        c,
        400,
        "invalid_request",
        "Send a JSON object with the field email.",
        'For example {"email":"ada@local.batzar.test"}.',
      );
    }
    const email = parsed.email.toLowerCase();
    const ownerId = await c.env.STORES.accounts.owners.idOf(email);
    if (ownerId === undefined) {
      return failure(
        c,
        404,
        "owner_not_found",
        "No local Owner holds this address.",
        "Run `pnpm --filter @batzar/api seed` or choose one of the Owners listed on /sign-in.",
      );
    }

    await endPreviousSession(c);
    await ensurePersonalWorkspace(c.env, ownerId);

    const now = Date.now();
    const token = randomBytes(32).toString("base64url");
    await c.env.STORES.accounts.owners.createSession({
      id: newId("ses", now),
      ownerId,
      token,
      createdAt: now,
      expiresAt: now + sessionLifetimeSeconds * 1000,
    });
    const signed = await signCookieValue(authSecret(c.env), token);
    const secure = new URL(c.env.SITE_ORIGIN).protocol === "https:";
    const name = cookieName(c.env, "session_token");
    c.header(
      "Set-Cookie",
      `${name}=${signed}; Max-Age=${String(sessionLifetimeSeconds)}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
    );
    c.header("Cache-Control", "no-store");
    return c.json({ signed_in: true, owner_id: ownerId });
  });
}
