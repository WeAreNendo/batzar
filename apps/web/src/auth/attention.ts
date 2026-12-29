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
 * What an Owner sends from a row of "Needs your attention" on Home (#416), or from the Thread the
 * Inbox shows (#412): an answer, an acknowledgement with an answer or not, or "Mark handled".
 */

/** What the page shows of a write that did not go through, with the Thread it is about. */
export interface RowRefused {
  /** The Thread of the row, as `threadOf` names it. */
  readonly thread: string;
  readonly refused: WriteRefused;
  /** Whether the answer was refused, went out before the rest was, or was not sent at all. */
  readonly answer: "refused" | "sent" | "none";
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
 * Sends what `form`, posted from `page`, carries. Answers the address to go to once it is done, with
 * the Thread to show next, or what to show of the refusal. An answer goes first, then the items it settles: sent again after a failure in between,
 * its key makes the API answer with the Message already written, and only the items are left to do.
 */
export async function settleRow(
  api: Api,
  request: Request,
  form: FormData,
  page: "/home" | "/inbox",
): Promise<{ readonly goTo: string } | RowRefused> {
  const key = keyOf(form);
  const { body } = valuesOf(form);
  const projectId = identifierIn(form.get("project_id"));
  const threadId = identifierIn(form.get("thread_id"));
  const row = { thread: `${projectId}/${threadId}`, key };
  const items = form.getAll("item_id").map(identifierIn);
  const intent = form.get("intent");
  const next = form.get("next");
  const following = typeof next === "string" && isIdentifier(next) ? `=${next}` : "";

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
      return { ...row, refused, answer: "refused", body: valuesAfter(refused, values).body };
    }
    // Whatever keeps the items, even an API that no longer answers, the page says the answer is sent.
    const failed = await handleItems(api, request, items, `${key.slice(0, 200)}-handle`).catch(() =>
      restRefused(),
    );
    if (failed !== undefined) {
      return { ...row, refused: restRefused(failed), answer: "sent", body: "" };
    }
    return { goTo: `${page}?answered${following}` };
  }

  const refused = await handleItems(api, request, items.length === 0 ? ["missing"] : items, key);
  return refused === undefined
    ? { goTo: `${page}?handled${following}` }
    : { ...row, refused, answer: "none", body };
}
