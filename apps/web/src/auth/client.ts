/**
 * Calls to the sign-in operations of the API, from the browser. They go to `/auth/*` on the
 * website's own origin, which the Worker forwards to the API, so the session cookie is the
 * website's (ADR-0012).
 */

/** A refusal: its status, the API's code when it gave one, and a message to show as it is. */
export interface Refused {
  ok: false;
  status: number;
  code: string | undefined;
  message: string;
}

export type Answer = { ok: true; body: unknown } | Refused;

/** The API's code in a refusal, when it gave one. */
function codeOf(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "code" in body &&
    typeof body.code === "string"
    ? body.code
    : undefined;
}

/** The message of a failure, from the API's `{code, message, hint}` or from Better Auth. */
function messageOf(status: number, body: unknown): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "message" in body &&
    typeof body.message === "string" &&
    body.message !== ""
  ) {
    const hint = "hint" in body && typeof body.hint === "string" ? ` ${body.hint}` : "";
    return `${body.message}${hint}`;
  }
  if (status === 429) {
    return "Too many attempts. Wait a minute, then try again.";
  }
  return "Something went wrong. Try again.";
}

/** Sends a request to a sign-in operation; a body makes it a POST of JSON, unless `method` says otherwise. */
export function call(
  path: string,
  body?: unknown,
  method: "GET" | "POST" | "DELETE" = body === undefined ? "GET" : "POST",
): Promise<Answer> {
  return ask(
    path,
    body === undefined
      ? { method, headers: { accept: "application/json" } }
      : {
          method,
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
}

/**
 * Sends a form to the page that holds it, as a dialog does in its place: the page answers JSON, with
 * the address of what it wrote.
 */
export async function sendForm(
  path: string,
  form: FormData,
): Promise<{ ok: true; address: string } | Refused> {
  const answer = await ask(path, {
    method: "POST",
    headers: { accept: "application/json" },
    body: form,
  });
  if (!answer.ok) {
    return answer;
  }
  const { body } = answer;
  return typeof body === "object" &&
    body !== null &&
    "address" in body &&
    typeof body.address === "string"
    ? { ok: true, address: body.address }
    : // Signed out meanwhile: the page sent the browser to sign in.
      { ok: false, status: 401, code: undefined, message: "Sign in again, then send it again." };
}

/**
 * Leads to `address`, what a form wrote, which the page then reads again: when only its fragment
 * differs from the address shown, the browser would read nothing.
 */
export function leadTo(address: string): void {
  const next = new URL(address, window.location.href);
  const { pathname, search } = window.location;
  window.location.assign(next.href);
  if (next.pathname === pathname && next.search === search) {
    window.location.reload();
  }
}

async function ask(path: string, init: RequestInit): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    return {
      ok: false,
      status: 0,
      code: undefined,
      message: "The network failed. Check the connection.",
    };
  }
  const parsed: unknown = await response.json().catch(() => null);
  return response.ok
    ? { ok: true, body: parsed }
    : {
        ok: false,
        status: response.status,
        code: codeOf(parsed),
        message: messageOf(response.status, parsed),
      };
}

/**
 * Makes a change, then reloads the page, which reads what changed again on the server. Answers the
 * refusal, or `undefined` once the page is on its way.
 */
export async function attempt(path: string, body: unknown): Promise<Refused | undefined> {
  const answer = await call(path, body);
  if (!answer.ok) {
    return answer;
  }
  window.location.reload();
  return undefined;
}

/** `attempt`, for a page that shows only the message of a refusal. */
export async function change(path: string, body: unknown): Promise<string | undefined> {
  return (await attempt(path, body))?.message;
}

/**
 * Signs the Owner out of this browser, then leads to the sign-in page. Answers the message of a
 * refusal, or `undefined` once the page is on its way.
 */
export async function signOut(): Promise<string | undefined> {
  const answer = await call("/auth/sign-out", {});
  if (!answer.ok) {
    return answer.message;
  }
  window.location.assign("/sign-in");
  return undefined;
}
