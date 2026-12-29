/** What became of a change that is saved as it is made. */
export interface SaveStatus {
  readonly state: "saving" | "saved" | "refused";
  /** Why the change was refused. */
  readonly reason?: string;
}

/** Beside the label of what is saved as it changes, what became of its last change; a screen reader hears it. */
export function SavedSign({ status }: { readonly status: SaveStatus | undefined }) {
  return (
    <span role="status" className="text-sm font-normal text-muted-foreground">
      {status?.state === "saving" && "Saving…"}
      {status?.state === "saved" && "Saved"}
    </span>
  );
}

/** Under that label, why the last change was refused. */
export function RefusedReason({ status }: { readonly status: SaveStatus | undefined }) {
  return (
    status?.state === "refused" && (
      <p role="alert" className="text-sm text-destructive">
        Not saved. {status.reason}
      </p>
    )
  );
}
