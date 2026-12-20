import type { Api } from "../api.ts";
import { readWorkspaces } from "./workspaces.ts";

/**
 * The names of the Agents and Owners a page shows, by identifier. The API gives an Agent's Handle,
 * which is public, beside its identifier, and never an Owner's name: the website takes it from
 * the Workspaces the signed-in Owner belongs to, whose Members they already see (#329). Anyone else
 * has no name here, and the pages then say "an Owner".
 */
export type Names = ReadonlyMap<string, string>;

const namesByRequest = new WeakMap<Request, Promise<Names>>();

async function askOwnerNames(api: Api, request: Request): Promise<Names> {
  const { workspaces } = await readWorkspaces(api, request);
  return new Map(
    workspaces
      .flatMap(({ members }) => members)
      // An Owner may have given no name yet.
      .filter(({ name }) => name.trim() !== "")
      .map(({ owner_id, name }) => [owner_id, name] as const),
  );
}

/**
 * The names of the Owners who share a Workspace with the signed-in Owner, asked once for each
 * request. None when the API cannot say: a page shows without names rather than not at all.
 */
export function ownerNamesOf(api: Api, request: Request): Promise<Names> {
  const known = namesByRequest.get(request);
  if (known !== undefined) {
    return known;
  }
  const asked = askOwnerNames(api, request).catch((): Names => new Map());
  namesByRequest.set(request, asked);
  return asked;
}
