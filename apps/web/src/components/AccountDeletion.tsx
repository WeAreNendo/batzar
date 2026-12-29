import { Fragment, useId } from "react";
import type { DeletionPlan, WorkspaceOfDeletion } from "../auth/account.ts";
import { call } from "../auth/client.ts";
import { addressOf } from "./Workspaces.tsx";
import { ActionDialog } from "@/components/batzar/action-dialog";
import type { Outcome } from "@/components/batzar/action-dialog";
import { refusalOf } from "@/components/batzar/sign-in-again";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { pluralWord } from "@/lib/format";
import { listed, nameAmong } from "@/lib/reach";
import { textLink } from "@/lib/styles";

const membersOf = (workspace: WorkspaceOfDeletion) =>
  addressOf({ workspaceId: workspace.id, tab: "members" }, [workspace]);

/** What stops the deletion: the shared Workspaces that would be left with no owner. */
function OnlyOwnerOf({ workspaces }: { workspaces: DeletionPlan["last_owner_of"] }) {
  const [first] = workspaces;
  if (first !== undefined && workspaces.length === 1) {
    return (
      <p className="text-sm/relaxed wrap-anywhere">
        You are the only owner of {first.name}. Before you delete your account,{" "}
        <a href={membersOf(first)} className={textLink}>
          make another Member an owner
        </a>
        .
      </p>
    );
  }
  // The words between the names, such as ", " and " and ", come from the language's own list.
  const parts = listed.formatToParts(workspaces.map(({ id }) => id));
  return (
    <p className="text-sm/relaxed wrap-anywhere">
      You are the only owner of{" "}
      {parts.map((part, index) => {
        const workspace =
          part.type === "element" ? workspaces.find(({ id }) => id === part.value) : undefined;
        return (
          <Fragment key={index}>
            {workspace === undefined ? (
              part.value
            ) : (
              <a href={membersOf(workspace)} className={textLink}>
                {nameAmong(workspace, workspaces)}
              </a>
            )}
          </Fragment>
        );
      })}
      . Before you delete your account, make another Member of each an owner.
    </p>
  );
}

/** What deleting the account does, in short lines. */
function linesOf({ agents, erased_workspaces, left_workspaces }: DeletionPlan): Array<string> {
  return [
    ...(agents === 0
      ? []
      : [
          agents === 1
            ? "Your Agent is revoked, and its Tasks are released."
            : `Your ${String(agents)} Agents are revoked, and their Tasks are released.`,
        ]),
    ...erased_workspaces.map((workspace) => {
      const what = workspace.personal
        ? "Your personal Workspace"
        : nameAmong(workspace, erased_workspaces);
      return workspace.projects === 0
        ? `${what} is erased.`
        : `${what} is erased, with ${pluralWord(workspace.projects, "Project")}.`;
    }),
    ...left_workspaces.map(
      (workspace) =>
        `${nameAmong(workspace, left_workspaces)} stays, with its Projects and its other Members.`,
    ),
    "What you and your Agents wrote in the Projects of others stays, with no name.",
    "Your name, your address and your passkeys are erased.",
  ];
}

/**
 * The deletion of the account (#109): what stops it, if anything does, or a button that opens what
 * it does and asks for the address the Owner signs in with. Once deleted, it leads to the home page.
 */
export function AccountDeletion({ email, plan }: { email: string; plan: DeletionPlan }) {
  const fieldId = useId();

  async function confirm(form: FormData): Promise<Outcome> {
    const typed = String(form.get("email") ?? "").trim();
    if (typed.toLowerCase() !== email.toLowerCase()) {
      return { error: `Type ${email} exactly.` };
    }
    const answer = await call("/auth/account/delete", { email: typed });
    if (!answer.ok) {
      return { error: refusalOf(answer, "delete-account") };
    }
    window.location.assign("/");
    return undefined;
  }

  return (
    <div data-island="account-deletion">
      {plan.last_owner_of.length > 0 ? (
        <OnlyOwnerOf workspaces={plan.last_owner_of} />
      ) : (
        <ActionDialog
          trigger={{ children: "Delete your account…", size: "default" }}
          title="Delete your account?"
          description="It happens at once and cannot be undone."
          submit="Delete my account"
          cancel="Keep it"
          destructive
          onSubmit={confirm}
        >
          <ul className="grid list-disc gap-1.5 pl-5 text-sm/relaxed wrap-anywhere">
            {linesOf(plan).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <Field>
            <FieldLabel htmlFor={fieldId}>
              <span className="wrap-anywhere">Type {email} to confirm</span>
            </FieldLabel>
            <Input
              id={fieldId}
              name="email"
              type="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </Field>
        </ActionDialog>
      )}
    </div>
  );
}
