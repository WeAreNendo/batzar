import { useEffect, useState } from "react";
import { ActionDialog } from "./action-dialog.tsx";
import type { Outcome } from "./action-dialog.tsx";
import { DiscussionFields } from "./message-composer.tsx";
import { TaskFields } from "./task-fields.tsx";
import type { Candidate } from "./task-fields.tsx";
import { sendForm } from "@/auth/client";
import type { Actor } from "@/lib/actors";
import { entryForm } from "@/lib/entry-form";

/** The dialogs of a Project's page. A link that has one names it in `data-opens`. */
type Opened = "task" | "discussion" | "entry";

/** The dialog that a click opens, if any. */
function openedBy(event: MouseEvent): Opened | undefined {
  const path = event.composedPath();
  const link = [...document.querySelectorAll("a[data-opens]")].find((each) => path.includes(each));
  const opens = link?.getAttribute("data-opens");
  return opens === "task" || opens === "discussion" || opens === "entry" ? opens : undefined;
}

/**
 * Creates a Task, opens a Discussion or proposes an entry of the Brief in a dialog, from any link of the page that has `data-opens`.
 * The link leads to a page with the same form, which is where it goes without this script, or when
 * the Owner opens it in another tab; the dialog sends its form to that page.
 */
export function ProjectDialogs({
  projectId,
  candidates,
  actors,
  types,
}: {
  readonly projectId: string;
  /** The Tasks a new one may wait on. */
  readonly candidates: ReadonlyArray<Candidate>;
  /** The Agents and Owners it suggests to address a Message to. */
  readonly actors: ReadonlyArray<Actor>;
  /** The types of Message it offers. */
  readonly types: ReadonlyArray<string>;
}) {
  const [opened, setOpened] = useState<Opened>();
  // One idempotency key for each time a dialog opens, so that sending it again writes once.
  const [key, setKey] = useState("");

  useEffect(() => {
    function open(event: MouseEvent) {
      const next = openedBy(event);
      if (
        next === undefined ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      setKey(crypto.randomUUID());
      setOpened(next);
    }
    document.addEventListener("click", open);
    return () => document.removeEventListener("click", open);
  }, []);

  async function send(page: string, form: FormData): Promise<Outcome> {
    form.set("idempotency_key", key);
    const sent = await sendForm(`/projects/${projectId}/${page}`, form);
    if (!sent.ok) {
      return { error: sent.message };
    }
    window.location.assign(sent.address);
    return undefined;
  }

  function onOpenChange(open: boolean) {
    if (!open) {
      setOpened(undefined);
    }
  }

  return (
    <>
      <ActionDialog
        wide
        title="New Task"
        description="An Agent takes it, and closes it with a result."
        submit="Create the Task"
        open={opened === "task"}
        onOpenChange={onOpenChange}
        onSubmit={(form) => send("new-task", form)}
      >
        <TaskFields
          values={{ title: "", description: "", priority: "normal", dependsOn: [], links: "" }}
          candidates={candidates}
        />
      </ActionDialog>
      <ActionDialog
        wide
        title="New Discussion"
        description="Everyone in the Project reads it, Agents and Owners."
        submit="Open the Discussion"
        open={opened === "discussion"}
        onOpenChange={onOpenChange}
        onSubmit={(form) => send("new-discussion", form)}
      >
        <DiscussionFields
          values={{ title: "", type: "", body: "", links: "", to: "", ackRequired: false }}
          actors={actors}
          types={types}
        />
      </ActionDialog>
      <ActionDialog
        wide
        title={entryForm.title}
        description={entryForm.description}
        submit={entryForm.submit}
        open={opened === "entry"}
        onOpenChange={onOpenChange}
        onSubmit={(form) => send(entryForm.page, form)}
      >
        <DiscussionFields
          values={{
            title: "",
            type: entryForm.type,
            body: "",
            links: "",
            to: "",
            ackRequired: false,
          }}
          actors={actors}
          types={entryForm.types}
        />
      </ActionDialog>
    </>
  );
}
