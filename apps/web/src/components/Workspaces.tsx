import { MailIcon, PlusIcon, UsersIcon } from "lucide-react";
import type { OwnedAgent } from "../auth/agents.ts";
import { change } from "../auth/client.ts";
import { workspaceRoles } from "../auth/workspaces.ts";
import type { ListedWorkspace, ReceivedInvitation, WorkspacesPage } from "../auth/workspaces.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import { Callout } from "@/components/batzar/callout";
import { EmptyState } from "@/components/batzar/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { pluralWord } from "@/lib/format";
import { rowLink } from "@/lib/styles";
import { cn } from "@/lib/utils";

export const slugPattern = "[a-z0-9]+(-[a-z0-9]+)*";

export function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "");
}

interface WorkspaceIdentityInput {
  readonly name: string;
  readonly slug: string;
}

export function namesOf(form: FormData): WorkspaceIdentityInput {
  return { name: text(form, "name"), slug: text(form, "slug") };
}

/** The tabs of a Workspace's view. */
export const workspaceTabs = ["overview", "members", "settings"] as const;
export type WorkspaceTab = (typeof workspaceTabs)[number];

/** A Workspace's view, as the address of `/workspaces` names it. */
export interface WorkspaceView {
  readonly workspaceId: string | null;
  readonly tab: WorkspaceTab;
}

/**
 * The view that a query of `/workspaces` names: `?w=` a Workspace's slug, or its identifier as
 * `?workspace=` named it before, and `?tab=` one of its tabs, the overview by default. A Workspace
 * the Owner is not in shows the list.
 */
export function viewOf(
  search: URLSearchParams,
  workspaces: ReadonlyArray<{ readonly id: string; readonly slug: string }>,
): WorkspaceView {
  const named = search.get("w") ?? search.get("workspace");
  const workspace = workspaces.find((each) => each.slug === named || each.id === named);
  const tab = workspaceTabs.find((each) => each === search.get("tab")) ?? "overview";
  return { workspaceId: workspace?.id ?? null, tab: workspace === undefined ? "overview" : tab };
}

/** The address of a view, which a reload or a shared link opens again. */
export function addressOf(
  view: WorkspaceView,
  workspaces: ReadonlyArray<{ readonly id: string; readonly slug: string }>,
): string {
  const slug = workspaces.find((each) => each.id === view.workspaceId)?.slug;
  if (slug === undefined) {
    return "/workspaces";
  }
  const search = new URLSearchParams({ w: slug });
  if (view.tab !== "overview") {
    search.set("tab", view.tab);
  }
  return `/workspaces?${search.toString()}`;
}

/** An Agent of the Owner that may work in a Workspace, and how. */
export interface AgentHere {
  readonly agent: OwnedAgent;
  readonly access: "read" | "write";
}

/** The Owner's Agents granted a Workspace, without those revoked. */
export function agentsIn(
  workspace: Pick<ListedWorkspace, "id">,
  agents: ReadonlyArray<OwnedAgent>,
): Array<AgentHere> {
  return agents.flatMap((agent) => {
    const grant =
      agent.revoked_at === null
        ? agent.scope.workspaces.find((each) => each.id === workspace.id)
        : undefined;
    return grant === undefined ? [] : [{ agent, access: grant.access }];
  });
}

/** A role as a word on its own: "Owner". */
export function roleLabel(role: string): string {
  return workspaceRoles.find((known) => known.value === role)?.label ?? role;
}

/** A role in a sentence: "an owner", "a member". */
export function roleInWords(role: string): string {
  return `${/^[aeiou]/.test(role) ? "an" : "a"} ${role}`;
}

/** How many Members and Projects a team Workspace has. */
function sizeOf(workspace: ListedWorkspace): string {
  return `${pluralWord(workspace.members.length, "Member")}, ${pluralWord(workspace.projects.length, "Project")}.`;
}

/** The line under a Workspace's name on its own page. */
export function workspaceSummary(workspace: ListedWorkspace): string {
  return workspace.personal
    ? `${pluralWord(workspace.projects.length, "Project")}. This is your personal Workspace.`
    : `${sizeOf(workspace)} You are ${roleInWords(workspace.role)}.`;
}

/** The line under a Workspace's name in the list, where the columns have no room. */
function rowSummary(workspace: ListedWorkspace): string {
  return workspace.personal
    ? `Personal. ${pluralWord(workspace.projects.length, "Project")}.`
    : `You are ${roleInWords(workspace.role)}. ${sizeOf(workspace)}`;
}

/** Its Members, with the invitations that await an answer, which an `owner` or `admin` sees. */
function membersOf(workspace: ListedWorkspace): string {
  const invited = workspace.invitations.filter((each) => each.status === "pending").length;
  return invited === 0
    ? String(workspace.members.length)
    : `${workspace.members.length}, and ${invited} invited`;
}

/** How many Workspaces the Owner created, of the most they may. */
export function createdSummary({ created, limit }: Pick<WorkspacesPage, "created" | "limit">) {
  return created >= limit
    ? `You created ${limit} Workspaces, the most an Owner may create.`
    : `You created ${created} of the ${limit} you may create, besides your personal one.`;
}

/** What one does from the list: read the invitations received, and create a Workspace below the ceiling. */
export function WorkspaceActions({ created, limit }: Pick<WorkspacesPage, "created" | "limit">) {
  return (
    <div className="flex flex-wrap gap-2">
      <a href="/invitations" className={cn(buttonVariants({ variant: "outline" }))}>
        <MailIcon data-icon="inline-start" />
        Your invitations
      </a>
      {created < limit && (
        <ActionDialog
          trigger={{
            children: (
              <>
                <PlusIcon data-icon="inline-start" />
                Create a Workspace
              </>
            ),
            size: "default",
          }}
          title="Create a Workspace"
          description="You are its first owner. Grant your Agents access to it on the Agents page."
          submit="Create the Workspace"
          onSubmit={(form) => outcomeOf(change("/auth/workspaces", namesOf(form)))}
        >
          <Field>
            <FieldLabel htmlFor="workspace-name">Name</FieldLabel>
            <Input id="workspace-name" name="name" required maxLength={100} />
          </Field>
          <Field>
            <FieldLabel htmlFor="workspace-slug">Slug, unique across Batzar</FieldLabel>
            <Input
              id="workspace-slug"
              name="slug"
              required
              maxLength={30}
              pattern={slugPattern}
              title="Lowercase letters, digits and inner hyphens, at most 30 characters."
              aria-describedby="workspace-slug-note"
              autoCapitalize="none"
              spellCheck={false}
            />
            <FieldDescription id="workspace-slug-note">
              Lowercase letters, digits and inner hyphens, at most 30 characters.
            </FieldDescription>
          </Field>
        </ActionDialog>
      )}
    </div>
  );
}

/**
 * The signed-in Owner's Workspaces (issue #427): an even table, whose rows each open a Workspace.
 * In a narrow place, a row is the name and one line. It needs no script.
 */
export function WorkspaceList({
  page,
  agents,
  pendingInvitations = [],
}: {
  page: WorkspacesPage;
  /** The Owner's Agents, or nothing when the API could not say. */
  agents?: ReadonlyArray<OwnedAgent> | undefined;
  pendingInvitations?: ReadonlyArray<ReceivedInvitation> | undefined;
}) {
  const column = "hidden px-3 @2xl:table-cell";
  return (
    <div className="grid gap-6">
      {pendingInvitations.length > 0 && (
        <Callout
          variant="info"
          title={`You have ${pluralWord(pendingInvitations.length, "pending Workspace invitation")}`}
          actions={
            <a href="/invitations" className={cn(buttonVariants({ size: "sm" }))}>
              Review invitations
            </a>
          }
        >
          Accepting a Workspace invitation adds membership; grant Agents access separately on
          Agents.
        </Callout>
      )}
      {page.workspaces.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="You belong to no Workspace"
          description="A Workspace holds the Projects its Members share. Create one, or accept an invitation to one."
        />
      ) : (
        <div className="@container overflow-hidden rounded-xl border bg-card text-card-foreground">
          <Table className="table-fixed">
            <TableHeader className="hidden @2xl:table-header-group">
              <TableRow className="hover:bg-transparent [&_th]:font-normal [&_th]:text-muted-foreground">
                <TableHead className="px-5">Name</TableHead>
                <TableHead className="w-28 px-3">Your role</TableHead>
                <TableHead className="w-36 px-3">Members</TableHead>
                <TableHead className="w-24 px-3">Projects</TableHead>
                {agents !== undefined && <TableHead className="w-32 px-3">Your Agents</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.workspaces.map((workspace) => (
                <TableRow key={workspace.id} data-workspace={workspace.id} className="relative">
                  <TableCell className="px-4 py-3.5 whitespace-normal @2xl:px-5">
                    <a
                      href={addressOf(
                        { workspaceId: workspace.id, tab: "overview" },
                        page.workspaces,
                      )}
                      className={cn(rowLink, "text-base font-semibold @2xl:text-sm")}
                    >
                      {workspace.name}
                    </a>
                    <p className="mt-0.5 text-muted-foreground @2xl:hidden">
                      {rowSummary(workspace)}
                    </p>
                  </TableCell>
                  <TableCell className={column}>
                    {workspace.personal ? "Personal" : roleLabel(workspace.role)}
                  </TableCell>
                  <TableCell className={cn(column, "tabular-nums")}>
                    {membersOf(workspace)}
                  </TableCell>
                  <TableCell className={cn(column, "tabular-nums")}>
                    {workspace.projects.length}
                  </TableCell>
                  {agents !== undefined && (
                    <TableCell className={cn(column, "tabular-nums")}>
                      {agentsIn(workspace, agents).length}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
