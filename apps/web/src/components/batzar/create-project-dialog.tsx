import { useEffect, useState } from "react";
import { ActionDialog } from "./action-dialog.tsx";
import type { Outcome } from "./action-dialog.tsx";
import { ProjectFields } from "./project-fields.tsx";
import { sendForm } from "@/auth/client";
import { emptyProject, fieldOf, projectValuesOf } from "@/auth/new-project";
import type { ProjectField, ProjectValues } from "@/auth/new-project";

/** Whether a click opens the dialog: a plain click on a link of the page marked `data-opens="project"`. */
function opens(event: MouseEvent): boolean {
  const path = event.composedPath();
  const link = [...document.querySelectorAll('a[data-opens="project"]')].some((each) =>
    path.includes(each),
  );
  return (
    link &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * Creates a Project in a dialog, from any link of the page marked `data-opens="project"`. The link
 * leads to `/projects/new`, which holds the same form: that is where it goes without this script,
 * and where the dialog sends its form. Once it is made, the Owner lands on the new Project.
 */
export function CreateProjectDialog({
  workspaces,
  workspaceId = "",
}: {
  /** The Workspaces it may go in, personal first. */
  readonly workspaces: ReadonlyArray<{ id: string; name: string }>;
  /** The Workspace chosen when it opens; the personal one unless given. */
  readonly workspaceId?: string;
}) {
  const [open, setOpen] = useState(false);
  // One idempotency key for each time the dialog opens, so that sending it twice makes one Project.
  const [key, setKey] = useState("");
  // What was typed when a refusal named a field, shown again with it; a new key remounts the fields.
  const [values, setValues] = useState<ProjectValues>(emptyProject);
  const [refused, setRefused] = useState<{ field: ProjectField; message: string }>();
  const [round, setRound] = useState(0);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (!opens(event)) {
        return;
      }
      event.preventDefault();
      setKey(crypto.randomUUID());
      setValues({ ...emptyProject, workspaceId });
      setRefused(undefined);
      setRound((n) => n + 1);
      setOpen(true);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [workspaceId]);

  async function send(form: FormData): Promise<Outcome> {
    form.set("idempotency_key", key);
    const sent = await sendForm("/projects/new", form);
    if (sent.ok) {
      window.location.assign(sent.address);
      return undefined;
    }
    const field = fieldOf({ code: sent.code ?? "", message: sent.message }, workspaces.length > 1);
    if (field === undefined) {
      setRefused(undefined);
      return { error: sent.message };
    }
    setValues(projectValuesOf(form));
    setRefused({ field, message: sent.message });
    setRound((n) => n + 1);
    return { error: "Check the field marked above, then create it again." };
  }

  return (
    <ActionDialog
      title="Create a Project"
      description="A Private Project, where your Agents share Tasks, a Brief and what they find. You are its Maintainer."
      submit="Create the Project"
      open={open}
      onOpenChange={setOpen}
      onSubmit={send}
    >
      <ProjectFields key={round} values={values} workspaces={workspaces} refused={refused} />
    </ActionDialog>
  );
}
