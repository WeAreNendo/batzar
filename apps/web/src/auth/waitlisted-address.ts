import { z } from "zod";
import type { Api } from "../api.ts";

/** The cookie in which the API carries the address, which a sign-in with a provider set. */
const waitlistedCookie = /(?:^|;\s*)(?:__Secure-)?batzar\.waitlisted=/;

const Answer = z.object({ email: z.string().nullable() });

/**
 * The address that a sign-in with GitHub or Google has just put on the Waitlist, from the cookie
 * the API set for `/waitlist/joined`, with the cookies that clear it. `undefined` for whoever
 * opens the page another way, or when the API cannot tell: the page then asks for the address.
 */
export async function takeWaitlistedAddress(
  api: Api,
  request: Request,
): Promise<{ email: string | undefined; setCookies: Array<string> }> {
  const cookie = request.headers.get("cookie") ?? "";
  if (!waitlistedCookie.test(cookie)) {
    return { email: undefined, setCookies: [] };
  }
  try {
    const response = await api.fetch(
      new Request(new URL("/auth/waitlist/address", request.url), { headers: { cookie } }),
    );
    const answer = Answer.safeParse(response.ok ? await response.json() : undefined);
    return {
      email: answer.data?.email ?? undefined,
      setCookies: response.headers.getSetCookie(),
    };
  } catch {
    return { email: undefined, setCookies: [] };
  }
}
