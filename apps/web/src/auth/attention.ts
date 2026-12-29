import type { Api } from "../api.ts";
import { isIdentifier } from "./projects.ts";
import {
  emptyValues,
  handleItems,
  identifierIn,
  keyOf,
  valuesAfter,
  valuesOf,
  writeMessage,
} from "./writes.ts";
import type { WriteRefused } from "./writes.ts";

/**
 * What an Owner sends from a row of "Needs your attention" on Home (#416): an answer, an
 * acknowledgement with an answer or not, or "Mark handled".
 */

/** What Home shows of a write that did not go through, in the row it came from. */
export interface RowRefused {
  /** The Thread of the row, as `threadOf` names it. */
  readonly thread: string;
  readonly refused: WriteRefused;
  /** Whether the answer went out before: only the rest of the row is left to settle. */
  readonly answered: boolean;
  /** What was typed, with the key it was sent with, so that it makes one Message however often sent. */
  readonly body: string;
  readonly key: string;
}

/** Why the items of a row stay after its answer went out, whatever kept them. */
function restRefused(refused?: WriteRefused): WriteRefused {
  return {
    code: "not_handled",
    status: 502,
    hint: "Mark them handled below.",
    ...refused,
    message: "Your answer is sent, but not everything here could be marked handled.",
  };
}

/**
 * Sends what `form` carries. Answers the address Home goes to once it is done, or what its row
 * shows. An answer goes first, then the items it settles: sent again after a failure in between,
 * its key makes the API answer with the Message already written, and only the items are left to do.
 */
export async function settleRow(
  api: Api,
  request: Request,
  form: FormData,
): Promise<{ readonly goTo: string } | RowRefused> {
  const key = keyOf(form);
  const { body } = valuesOf(form);
  const projectId = identifierIn(form.get("project_id"));
  const threadId = identifierIn(form.get("thread_id"));
  const row = { thread: `${projectId}/${threadId}`, key };
  const items = form.getAll("item_id").map(identifierIn);
  const intent = form.get("intent");

  // An acknowledgement goes with an answer only where the Owner typed one.
  if (intent === "answer" || (intent === "acknowledge" && body !== "")) {
    const values = { ...emptyValues, body };
    const written = await writeMessage(api, request, {
      projectId,
      threadId,
      key,
      values,
      repliesTo: identifierIn(form.get("replies_to")),
    });
    if (!written.ok) {
      const { refused } = written;
      return { ...row, refused, answered: false, body: valuesAfter(refused, values).body };
    }
    // Whatever keeps the items, even an API that no longer answers, the page says the answer is sent.
    const failed = await handleItems(api, request, items, `${key.slice(0, 200)}-handle`).catch(() =>
      restRefused(),
    );
    if (failed !== undefined) {
      return { ...row, refused: restRefused(failed), answered: true, body: "" };
    }
    // The next row opens in the place of the one that leaves.
    const next = form.get("next");
    return {
      goTo: `/home?answered${typeof next === "string" && isIdentifier(next) ? `=${next}` : ""}`,
    };
  }

  const refused = await handleItems(api, request, items.length === 0 ? ["missing"] : items, key);
  return refused === undefined ? { goTo: "/home" } : { ...row, refused, answered: false, body };
}
