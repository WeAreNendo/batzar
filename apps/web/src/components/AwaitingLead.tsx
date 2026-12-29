import { useStillPending } from "@/lib/answered-invitations";

/** How much awaits the Owner, under the title of Home: the items of their Inbox and their invitations. */
export function AwaitingLead({
  awaiting,
  invitations,
}: {
  /** The items of the Inbox, or nothing when the API could not say. */
  awaiting: number | undefined;
  invitations: number;
}) {
  const pending = useStillPending(invitations);
  const count = (awaiting ?? 0) + pending;
  // An invitation is in no Project.
  const where = pending > 0 ? "" : " across your Projects";
  return (
    <p>
      {awaiting === undefined
        ? "What awaits you across your Projects."
        : count === 0
          ? "Nothing awaits you."
          : count === 1
            ? `1 item awaits you${where}.`
            : `${count} items await you${where}.`}
    </p>
  );
}
