import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { apiOf } from "../../api.ts";
import { readAgents } from "../../auth/agents.ts";
import { firstStepsOf, hasTask } from "../../auth/home.ts";
import { readSession, signedInHeaders } from "../../auth/session.ts";

// Which of the first steps of Home are done, for the page to ask while the Owner takes them
// elsewhere (`FirstStepsWatch`).
export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const api = apiOf(env, request);
  const signedIn = await readSession(api, request);
  if (signedIn === undefined) {
    return Response.json({ code: "not_signed_in" }, { status: 401 });
  }
  const page = await readAgents(api, request);
  const { done } = firstStepsOf(page, await hasTask(api, request, page.projects));
  const response = Response.json({ done });
  signedInHeaders(response.headers, signedIn.setCookies);
  return response;
};
