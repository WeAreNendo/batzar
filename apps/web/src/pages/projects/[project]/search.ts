import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { apiOf } from "../../../api.ts";
import { retryAfterOf } from "../../../auth/failure.ts";
import { isIdentifier } from "../../../auth/projects.ts";
import { searchProject } from "../../../auth/search.ts";
import { readSession, signedInHeaders } from "../../../auth/session.ts";
import { searchOf } from "../../../lib/search.ts";

// Rendered for each request: what the quick jump finds in one Project of the signed-in Owner, as
// JSON (issue #417). A search never spans Projects (ADR-0002).
export const prerender = false;

export const GET: APIRoute = async ({ params, request, url }) => {
  const api = apiOf(env, request);
  const signedIn = await readSession(api, request);
  if (signedIn === undefined) {
    return Response.json(
      { code: "not_signed_in", message: "You are signed out. Reload the page to sign in." },
      { status: 401 },
    );
  }
  const headers = new Headers();
  signedInHeaders(headers, signedIn.setCookies);
  const refuse = (status: number, code: string, message: string) =>
    Response.json({ code, message }, { status, headers });

  const search = searchOf(url.searchParams.get("q") ?? "");
  if (search === undefined) {
    return refuse(
      400,
      "invalid_search",
      "A search needs a letter or a digit, and 500 characters at most.",
    );
  }
  const id = params.project;
  try {
    const answer = isIdentifier(id)
      ? await searchProject(api, request, id, signedIn.session.owner.id, search)
      : undefined;
    return answer === undefined
      ? refuse(
          404,
          "project_not_found",
          "You cannot search this Project: it is not one you may read.",
        )
      : Response.json(answer, { headers });
  } catch (error) {
    const wait = retryAfterOf(error);
    if (wait !== undefined) {
      headers.set("Retry-After", String(wait));
      return refuse(429, "rate_limited", "Too many searches. Wait a minute, then try again.");
    }
    return refuse(502, "search_failed", "The search failed. Try again in a moment.");
  }
};
