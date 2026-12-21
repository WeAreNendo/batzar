import type { WriteRefused } from "./writes.ts";

/**
 * What the page of a form answers when a dialog sent the form (`sendForm` in `client.ts`), which
 * asks for JSON: where to go once it is written, or why it was refused. Without a script, the same
 * form posts to the same page, which answers a redirect or shows itself again.
 */

/** Whether a dialog sent the form, rather than the page of the form itself. */
export function sentByDialog(request: Request): boolean {
  return request.headers.get("accept")?.startsWith("application/json") === true;
}

export function writtenAt(address: string): Response {
  return Response.json({ address }, { status: 201, headers: { "cache-control": "no-store" } });
}

export function refusedTo(refused: WriteRefused): Response {
  const { status, code, message, hint } = refused;
  return Response.json(
    { code, message, hint },
    { status, headers: { "cache-control": "no-store" } },
  );
}
