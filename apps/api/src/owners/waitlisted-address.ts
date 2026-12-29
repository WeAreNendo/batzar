import { cookieName, cookies } from "./cookies.ts";
import { authSecret, signedCookieValue } from "./signing.ts";
import type { Env } from "../env.ts";

/**
 * The address that a sign-in with GitHub or Google has just put on the Waitlist, carried to the
 * website's page that says so (#433), which shows it once instead of asking for it again. It
 * travels in a cookie, never in an address of the website: signed, out of reach of scripts, sent to
 * that page only, and gone after a few minutes or once read.
 */

type Settings = Pick<Env, "SITE_ORIGIN" | "AUTH_SECRET">;

/** The one page of the website that receives the cookie. */
const page = "/waitlist/joined";

/** Long enough for the redirects back from the provider, on a slow connection. */
const lifetimeSeconds = 5 * 60;

/**
 * What a value starts with: `AUTH_SECRET` signs every cookie of sign-in alike, not its name, so a
 * value says what it is for.
 */
const purpose = "waitlisted:";

/** What setting a cookie takes, of the context of a Better Auth endpoint. */
interface CookieSetter {
  setSignedCookie: (
    name: string,
    value: string,
    secret: string,
    options: {
      path: string;
      maxAge: number;
      httpOnly: boolean;
      secure: boolean;
      sameSite: "lax";
    },
  ) => Promise<string>;
}

function attributes(env: Settings) {
  return {
    path: page,
    httpOnly: true,
    secure: new URL(env.SITE_ORIGIN).protocol === "https:",
    sameSite: "lax",
  } as const;
}

/** Sets the cookie on the answer of `context`, for `email`, proven by the provider at `now`. */
export async function carryWaitlistedAddress(
  env: Settings,
  context: CookieSetter,
  email: string,
  now: number,
): Promise<void> {
  await context.setSignedCookie(
    cookieName(env, "waitlisted"),
    `${purpose}${String(now + lifetimeSeconds * 1000)}:${email}`,
    authSecret(env),
    { ...attributes(env), maxAge: lifetimeSeconds },
  );
}

/** The address in the cookie of a request, if we signed it and it has not outlived its time. */
export async function waitlistedAddress(
  env: Settings,
  header: string | undefined,
  now: number,
): Promise<string | undefined> {
  const cookie = cookies(header).get(cookieName(env, "waitlisted"));
  const value = cookie === undefined ? undefined : await signedCookieValue(authSecret(env), cookie);
  const [, expiresAt, email] = /^waitlisted:(\d+):(.+)$/.exec(value ?? "") ?? [];
  return email !== undefined && Number(expiresAt) > now ? email : undefined;
}

/** The `Set-Cookie` header that clears the cookie. */
export function clearedWaitlistedAddress(env: Settings): string {
  const { path, secure } = attributes(env);
  return `${cookieName(env, "waitlisted")}=; Max-Age=0; Path=${path}; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax`;
}
