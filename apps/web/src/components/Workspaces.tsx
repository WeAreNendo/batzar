import type { FormEvent } from "react";
import {
  ArrowLeftIcon,
  BotIcon,
  ChevronRightIcon,
  FolderKanbanIcon,
  MailIcon,
  UsersIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { OwnedAgent } from "../auth/agents.ts";
import { call, change } from "../auth/client.ts";
import { limitFields } from "../auth/settings.ts";
import type { LimitName } from "../auth/settings.ts";
import {
  mayChangeRole,
  mayInvite,
  mayRename,
  removableMembers,
  workspaceRoles,
} from "../auth/workspaces.ts";
import type {
  ListedWorkspace,
  ReceivedInvitation,
  SentInvitation,
  WorkspaceRole,
  WorkspacesPage,
} from "../auth/workspaces.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import type { Outcome } from "@/components/batzar/action-dialog";
import { AccessLevelBadge, WorkspaceRoleBadge } from "@/components/batzar/badges";
import { BusyButton } from "@/components/batzar/busy-button";
import { Callout } from "@/components/batzar/callout";
import { EmptyState } from "@/components/batzar/empty-state";
import { RelativeTime } from "@/components/batzar/relative-time";
import { SettingsSection } from "@/components/batzar/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { pluralWord } from "@/lib/format";
import { card, code, textLink } from "@/lib/styles";
import { cn } from "@/lib/utils";

const slugPattern = "[a-z0-9]+(-[a-z0-9]+)*";

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "");
}

interface WorkspaceIdentityInput {
  readonly name: string;
  readonly slug: string;
}

function namesOf(form: FormData): WorkspaceIdentityInput {
  return { name: text(form, "name"), slug: text(form, "slug") };
}

function workspaceLimitsOf(form: FormData): Record<LimitName, number | string | null> {
  const value = (name: LimitName) => {
    const typed = text(form, name).trim();
    if (typed === "") {
      return null;
    }
    return /^\d+$/.test(typed) ? Number(typed) : typed;
  };
  return {
    writes_per_agent: value("writes_per_agent"),
    writes_per_owner: value("writes_per_owner"),
    lease_timeout_minutes: value("lease_timeout_minutes"),
  };
}

function emailNotSent(body: unknown): boolean {
  return (
    typeof body === "object" && body !== null && "email_sent" in body && body.email_sent === false
  );
}

async function invite(workspaceId: string, email: string): Promise<Outcome> {
  const answer = await call(`/auth/workspaces/${workspaceId}/invitations`, { email });
  if (!answer.ok) {
    return { error: answer.message };
  }
  if (emailNotSent(answer.body)) {
    return {
      notice:
        "The invitation is saved, but its email could not go out today. Tell them to sign in at /invitations with the address you invited, where they will find it.",
    };
  }
  window.location.reload();
  return undefined;
}

function shownName(name: string, unnamed = "an Owner with no name"): string {
  return name === "" ? unnamed : name;
}

function invitationTitle(workspace: ListedWorkspace, invitation: SentInvitation): string {
  if (invitation.status === "pending") {
    return invitation.email ?? "";
  }
  if (invitation.status === "accepted") {
    const name = workspace.members.find((member) => member.owner_id === invitation.member_id)?.name;
    return `Accepted by ${name === undefined || name === "" ? "an Owner" : name}`;
  }
  return `An invitation ${invitation.status}`;
}

function InvitationDates({ invitation }: { invitation: SentInvitation }) {
  const by = invitation.inviter_name === "" ? "an Owner" : invitation.inviter_name;
  if (invitation.status === "pending") {
    return (
      <>
        Sent by {by} <RelativeTime date={invitation.created_at} prefix="on" />, expires{" "}
        <RelativeTime date={invitation.expires_at} prefix="on" />
      </>
    );
  }
  if (invitation.settled_at === null) {
    return (
      <>
        Sent by {by} <RelativeTime date={invitation.created_at} prefix="on" />
      </>
    );
  }
  return (
    <>
      Settled <RelativeTime date={invitation.settled_at} prefix="on" />, sent by {by}{" "}
      <RelativeTime date={invitation.created_at} prefix="on" />
    </>
  );
}

interface MatchedAgent {
  readonly agent: OwnedAgent;
  readonly access: "read" | "write";
  readonly activeLeasesHere: number;
}

function agentsForWorkspace(
  workspace: ListedWorkspace,
  agents: ReadonlyArray<OwnedAgent> | undefined,
): Array<MatchedAgent> {
  if (agents === undefined) {
    return [];
  }
  const projectIds = new Set(workspace.projects.map((p) => p.id));
  const result: Array<MatchedAgent> = [];
  for (const agent of agents) {
    if (agent.revoked_at !== null) {
      continue;
    }
    const wsGrant = agent.scope.workspaces.find((g) => g.id === workspace.id);
    if (wsGrant === undefined) {
      continue;
    }
    const activeLeasesHere =
      agent.working_in !== undefined &&
      agent.working_in !== null &&
      projectIds.has(agent.working_in.id)
        ? (agent.active_leases ?? 0)
        : 0;
    result.push({ agent, access: wsGrant.access, activeLeasesHere });
  }
  return result;
}

function WorkspaceOverviewTab({
  workspace,
  matchedAgents,
}: {
  workspace: ListedWorkspace;
  matchedAgents: ReadonlyArray<MatchedAgent>;
}) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className={card}>
          <div className="text-xs text-muted-foreground">Members</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{workspace.members.length}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-muted-foreground">Projects</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {workspace.projects.length}
          </div>
        </div>
        <div className={card}>
          <div className="text-xs text-muted-foreground">Authorized Agents</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{matchedAgents.length}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={cn(card, "grid content-start gap-3")}>
          <h3 className="text-base font-semibold">Projects</h3>
          {workspace.projects.length === 0 ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              No Project yet. An Agent that may write in this Workspace creates one with{" "}
              <code className={code}>batzar project create</code>.
            </p>
          ) : (
            <ul className="divide-y">
              {workspace.projects.map((project) => (
                <li
                  key={project.id}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-sm"
                >
                  <a href={`/projects/${project.id}`} className={`${textLink} wrap-anywhere`}>
                    {project.name}
                  </a>
                  <span className="font-mono text-xs text-muted-foreground">{project.slug}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={cn(card, "grid content-start gap-3")}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Agents with Workspace reach</h3>
            <a
              href="/agents"
              className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              Manage scopes
            </a>
          </div>
          {matchedAgents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              None of your Agents currently hold a grant on this Workspace.
            </p>
          ) : (
            <ul className="divide-y">
              {matchedAgents.map(({ agent, access, activeLeasesHere }) => (
                <li
                  key={agent.id}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-sm"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <BotIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {agent.handle}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeLeasesHere > 0 && (
                      <Badge variant="lease" className="tabular-nums">
                        {pluralWord(activeLeasesHere, "Lease")}
                      </Badge>
                    )}
                    <AccessLevelBadge level={access} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** What giving `owner`, or replacing it by another role, changes for the Member. */
const roleConsequence: Record<WorkspaceRole, string> = {
  owner:
    "An owner does all that an admin does: invite and remove Members, rename the Workspace and set its limits. They also change the role of any other Member, yours included, and may remove an owner.",
  admin:
    "They stop changing roles and removing owners. As an admin, they still invite and remove Members, rename the Workspace and set its limits.",
  member:
    "They stop changing roles, inviting and removing Members, renaming the Workspace and setting its limits. As a member, they still work in its Projects.",
};

/**
 * The role of another Member, which an `owner` of the Workspace picks (issue #410). Giving or
 * withdrawing `owner` asks first, with what that role allows; the page reloads once it is changed.
 */
function MemberRole({
  workspace,
  member,
}: {
  workspace: ListedWorkspace;
  member: ListedWorkspace["members"][number];
}) {
  const [asked, setAsked] = useState<WorkspaceRole>("member");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const name = shownName(member.name);

  function save(role: WorkspaceRole): Promise<string | undefined> {
    return change(`/auth/workspaces/${workspace.id}/members/${member.owner_id}/role`, { role });
  }

  async function pick(value: string): Promise<void> {
    const role = workspaceRoles.find((known) => known.value === value)?.value;
    if (role === undefined || role === member.role || busy) {
      return;
    }
    setError(undefined);
    if (role === "owner" || member.role === "owner") {
      setAsked(role);
      setAsking(true);
      return;
    }
    setBusy(true);
    const refusal = await save(role);
    if (refusal !== undefined) {
      setError(refusal);
      setBusy(false);
    }
  }

  const toOwner = asked === "owner";
  return (
    <>
      <NativeSelect
        size="sm"
        aria-label={`Role of ${name}`}
        value={asking ? asked : member.role}
        disabled={busy}
        onChange={(event) => void pick(event.target.value)}
      >
        {workspaceRoles.map(({ value, label }) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <ActionDialog
        open={asking}
        onOpenChange={setAsking}
        title={
          toOwner
            ? `Make ${name} an owner of ${workspace.name}?`
            : `Withdraw the owner role from ${name}?`
        }
        description={roleConsequence[asked]}
        submit={toOwner ? "Make them an owner" : "Withdraw the owner role"}
        onSubmit={() => outcomeOf(save(asked))}
      />
      {error !== undefined && <FieldError className="order-last basis-full">{error}</FieldError>}
    </>
  );
}

function WorkspaceMembersTab({
  workspace,
  ownerId,
}: {
  workspace: ListedWorkspace;
  ownerId: string;
}) {
  const removable = new Set(removableMembers(workspace, ownerId));
  const pending = workspace.invitations.filter((inv) => inv.status === "pending");
  const settled = workspace.invitations.filter((inv) => inv.status !== "pending");

  return (
    <div className="grid gap-6">
      <section className={cn(card, "grid gap-3")}>
        <h3 className="text-base font-semibold">Members ({workspace.members.length})</h3>
        <ul className="divide-y">
          {workspace.members.map((member) => (
            <li
              key={member.owner_id}
              data-member={member.owner_id}
              className="flex min-h-11 flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0 text-sm"
            >
              <span className="min-w-0 font-medium wrap-anywhere">
                {shownName(member.name, "An Owner with no name")}
              </span>
              {mayChangeRole(workspace, ownerId, member.owner_id) ? (
                <MemberRole workspace={workspace} member={member} />
              ) : (
                <WorkspaceRoleBadge role={member.role} />
              )}
              {removable.has(member.owner_id) && (
                <div className="ml-auto">
                  <ActionDialog
                    trigger={{
                      children: "Remove",
                      variant: "destructive",
                      "aria-label": `Remove ${shownName(member.name)} from ${workspace.name}`,
                    }}
                    title={`Remove ${shownName(member.name)} from ${workspace.name}?`}
                    description="From that moment, they and their Agents reach none of its Projects: the Leases their Agents hold there end, their grants of the Workspace leave their Agents, and the Workspace's owners maintain the Projects that they alone maintained. What they wrote stays."
                    submit="Remove the Member"
                    destructive
                    onSubmit={() =>
                      outcomeOf(
                        change(
                          `/auth/workspaces/${workspace.id}/members/${member.owner_id}/remove`,
                          {},
                        ),
                      )
                    }
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {mayInvite(workspace) && (
        <section className={cn(card, "grid gap-4")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Invitations</h3>
            <ActionDialog
              trigger={{
                children: "Invite an Owner",
                variant: "default",
                size: "sm",
                "aria-label": `Invite an Owner to ${workspace.name}`,
              }}
              title={`Invite an Owner to ${workspace.name}`}
              description="The invitation is valid for a week. They accept it on their invitations page, signed in or signed up with this address, and join as a member. Their Agents reach the Workspace once they grant it to them on their Agents page."
              submit="Send the invitation"
              onSubmit={(form) => invite(workspace.id, text(form, "email"))}
            >
              <Field>
                <FieldLabel htmlFor="invited-email">Email address</FieldLabel>
                <Input
                  id="invited-email"
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="off"
                />
              </Field>
            </ActionDialog>
          </div>

          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No pending invitation. Invite an Owner to share this Workspace&apos;s Projects with
              them.
            </p>
          ) : (
            <ul className="divide-y">
              {pending.map((invitation) => (
                <li
                  key={invitation.id}
                  data-invitation={invitation.id}
                  data-status={invitation.status}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0 text-sm"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium wrap-anywhere">
                        {invitationTitle(workspace, invitation)}
                      </span>
                      <Badge variant="info">pending</Badge>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <InvitationDates invitation={invitation} />
                    </p>
                  </div>
                  <ActionDialog
                    trigger={{
                      children: "Withdraw",
                      "aria-label": `Withdraw the invitation to ${invitation.email ?? ""}`,
                    }}
                    title={`Withdraw invitation to ${invitation.email ?? "this address"}?`}
                    description="They will no longer be able to join using this invitation link."
                    submit="Withdraw invitation"
                    onSubmit={() =>
                      outcomeOf(
                        change(
                          `/auth/workspaces/${workspace.id}/invitations/${invitation.id}/withdraw`,
                          {},
                        ),
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          )}

          {settled.length > 0 && (
            <details className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground select-none">
                Past history ({settled.length})
              </summary>
              <ul className="mt-2 divide-y border-t pt-2">
                {settled.map((invitation) => (
                  <li
                    key={invitation.id}
                    data-invitation={invitation.id}
                    data-status={invitation.status}
                    className="py-2 first:pt-0 last:pb-0"
                  >
                    <p className="font-medium text-foreground">
                      {invitationTitle(workspace, invitation)}
                    </p>
                    <p className="mt-0.5">
                      <InvitationDates invitation={invitation} />
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            An address is kept only while its invitation is pending, and erased once it is accepted,
            declined, withdrawn or expired.
          </p>
        </section>
      )}
    </div>
  );
}

function WorkspaceSettingsTab({ workspace }: { workspace: ListedWorkspace }) {
  const [identityBusy, setIdentityBusy] = useState(false);
  const [identityError, setIdentityError] = useState<string | undefined>();
  const [quotasBusy, setQuotasBusy] = useState(false);
  const [quotasError, setQuotasError] = useState<string | undefined>();
  const canEdit = mayRename(workspace.role);

  async function saveIdentity(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (identityBusy) {
      return;
    }
    const form = new FormData(event.currentTarget);
    setIdentityBusy(true);
    setIdentityError(undefined);
    const names = namesOf(form);
    // The page reloads once it is saved: at the new slug, which still names this Workspace.
    const before = window.location.href;
    const search = new URLSearchParams(window.location.search);
    if (search.has("w")) {
      search.set("w", names.slug.trim());
      window.history.replaceState(null, "", `/workspaces?${search.toString()}`);
    }
    const refusal = await change(`/auth/workspaces/${workspace.id}`, names);
    if (refusal !== undefined) {
      window.history.replaceState(null, "", before);
      setIdentityError(refusal);
      setIdentityBusy(false);
    }
  }

  async function saveQuotas(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (quotasBusy) {
      return;
    }
    const form = new FormData(event.currentTarget);
    setQuotasBusy(true);
    setQuotasError(undefined);
    const refusal = await change(
      `/auth/workspaces/${workspace.id}/limits`,
      workspaceLimitsOf(form),
    );
    if (refusal !== undefined) {
      setQuotasError(refusal);
      setQuotasBusy(false);
    }
  }

  return (
    <div>
      <SettingsSection
        title="Identity & Slug"
        description="Rename this Workspace or change its unique slug. Changing the slug frees the old address immediately."
      >
        {canEdit ? (
          <form onSubmit={(event) => void saveIdentity(event)} className="grid gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="detail-ws-name">Name</FieldLabel>
                <Input
                  id="detail-ws-name"
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={workspace.name}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="detail-ws-slug">Slug</FieldLabel>
                <Input
                  id="detail-ws-slug"
                  name="slug"
                  required
                  maxLength={30}
                  pattern={slugPattern}
                  defaultValue={workspace.slug}
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <FieldDescription>
                  Lowercase letters, digits and inner hyphens, at most 30 characters.
                </FieldDescription>
              </Field>
            </FieldGroup>
            {identityError !== undefined && <FieldError>{identityError}</FieldError>}
            <div>
              <BusyButton type="submit" busy={identityBusy}>
                Save identity
              </BusyButton>
            </div>
          </form>
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Name</dt>
              <dd className="mt-0.5 font-medium">{workspace.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Slug</dt>
              <dd className="mt-0.5 font-mono text-xs">{workspace.slug}</dd>
            </div>
          </dl>
        )}
      </SettingsSection>

      <SettingsSection
        title="Default Project Quotas"
        description="Every Project in this Workspace inherits these defaults unless its own Maintainers override them. Clearing a field restores the platform default."
      >
        {canEdit ? (
          <form onSubmit={(event) => void saveQuotas(event)} className="grid gap-4">
            <FieldGroup>
              {limitFields.map(({ name, label, unit }) => {
                const limit = workspace.limits[name];
                return (
                  <Field key={name}>
                    <FieldLabel htmlFor={`ws-limit-${name}`}>{label}</FieldLabel>
                    <Input
                      id={`ws-limit-${name}`}
                      name={name}
                      type="number"
                      min={limit.floor}
                      max={limit.ceiling}
                      step="1"
                      className="max-w-44"
                      placeholder={String(limit.default)}
                      defaultValue={limit.value === null ? "" : String(limit.value)}
                      aria-describedby={`ws-limit-${name}-note`}
                    />
                    <FieldDescription id={`ws-limit-${name}-note`}>
                      {`Empty for platform default (${String(limit.default)}); from ${String(limit.floor)} to ${String(limit.ceiling)} ${unit}.`}
                    </FieldDescription>
                  </Field>
                );
              })}
            </FieldGroup>
            {quotasError !== undefined && <FieldError>{quotasError}</FieldError>}
            <div>
              <BusyButton type="submit" busy={quotasBusy}>
                Save quotas
              </BusyButton>
            </div>
          </form>
        ) : (
          <dl className="limits grid gap-4 sm:grid-cols-3">
            {limitFields.map(({ name, label, unit }) => {
              const limit = workspace.limits[name];
              return (
                <div key={name} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="order-first text-lg font-semibold tabular-nums">
                    {limit.value ?? limit.default}
                  </dd>
                  <dd className="text-xs leading-relaxed text-muted-foreground">
                    {`${limit.value === null ? "Platform default" : "Workspace override"}, ${String(limit.floor)}–${String(limit.ceiling)} ${unit}`}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </SettingsSection>

      {!workspace.personal && (
        <SettingsSection
          variant="destructive"
          title="Leave Workspace"
          description="You and your Agents lose access to its Projects immediately, and active Leases held there end. Its last owner makes another Member an owner first."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Joining again requires a new invitation from an owner or admin.
            </p>
            <ActionDialog
              trigger={{
                children: "Leave",
                variant: "destructive",
                size: "default",
                "aria-label": `Leave ${workspace.name}`,
              }}
              title={`Leave ${workspace.name}?`}
              description="You and your Agents stop reaching its Projects at once, and the Leases your Agents hold there end. Joining it again takes a new invitation. Its last owner makes another Member an owner first."
              submit="Leave the Workspace"
              destructive
              onSubmit={() => outcomeOf(change(`/auth/workspaces/${workspace.id}/leave`, {}))}
            />
          </div>
        </SettingsSection>
      )}
    </div>
  );
}

/** The tabs of a Workspace's view. */
const workspaceTabs = ["overview", "members", "settings"] as const;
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

/**
 * The signed-in Owner's Workspaces (`11 A Master Directory + Tabbed Detail`): directory overview
 * with summary cards and deep drill-down tabs for Overview, Members & Invitations, and
 * Settings & Quotas.
 */
export function Workspaces({
  page,
  ownerId,
  agents,
  pendingInvitations,
  initialView,
}: {
  page: WorkspacesPage;
  ownerId: string;
  agents?: ReadonlyArray<OwnedAgent> | undefined;
  pendingInvitations?: ReadonlyArray<ReceivedInvitation> | undefined;
  /** The view the page's address names, read on the server. */
  initialView?: WorkspaceView | undefined;
}) {
  const [view, setView] = useState<WorkspaceView>(
    initialView ?? { workspaceId: null, tab: "overview" },
  );
  const selectedId = view.workspaceId;
  const tab = view.tab;

  const selected = page.workspaces.find((ws) => ws.id === selectedId);
  const pendingCount = pendingInvitations?.length ?? 0;

  // Back and Forward move between the views opened, as their addresses say.
  useEffect(() => {
    const moved = () =>
      setView(viewOf(new URLSearchParams(window.location.search), page.workspaces));
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [page.workspaces]);

  /** Shows `next`, and writes it in the address: a new entry of history for another Workspace. */
  function show(next: WorkspaceView): void {
    const address = addressOf(next, page.workspaces);
    if (next.workspaceId === view.workspaceId) {
      window.history.replaceState(null, "", address);
    } else {
      window.history.pushState(null, "", address);
    }
    setView(next);
  }

  function openWorkspace(id: string | null): void {
    show({ workspaceId: id, tab: "overview" });
  }

  function setTab(next: WorkspaceTab): void {
    show({ workspaceId: selectedId, tab: next });
  }

  if (selected !== undefined) {
    const matchedAgents = agentsForWorkspace(selected, agents);
    return (
      <div data-island="workspaces" className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => openWorkspace(null)}>
              <ArrowLeftIcon data-icon="inline-start" />
              All Workspaces
            </Button>
            <span className="text-muted-foreground">/</span>
            <h2 className="text-xl font-semibold tracking-tight wrap-anywhere">{selected.name}</h2>
            <span className="font-mono text-xs text-muted-foreground">{selected.slug}</span>
            <WorkspaceRoleBadge role={selected.role} />
            {selected.personal && <Badge variant="outline">Personal</Badge>}
          </div>
        </div>

        <Tabs
          value={tab}
          onValueChange={(value: unknown) => {
            if (value === "overview" || value === "members" || value === "settings") {
              setTab(value);
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="members">
              Members &amp; Invitations ({selected.members.length})
            </TabsTrigger>
            <TabsTrigger value="settings">Settings &amp; Quotas</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="pt-4">
            <WorkspaceOverviewTab workspace={selected} matchedAgents={matchedAgents} />
          </TabsContent>
          <TabsContent value="members" keepMounted className="pt-4">
            <WorkspaceMembersTab workspace={selected} ownerId={ownerId} />
          </TabsContent>
          <TabsContent value="settings" keepMounted className="pt-4">
            <WorkspaceSettingsTab workspace={selected} />
          </TabsContent>
        </Tabs>
      </div>
    );
  }

  return (
    <div data-island="workspaces" className="grid gap-6">
      {pendingCount > 0 && (
        <Callout
          variant="info"
          title={`You have ${pluralWord(pendingCount, "pending Workspace invitation")}`}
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

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {page.created >= page.limit
            ? `You created ${String(page.limit)} Workspaces, the most an Owner may create.`
            : `You created ${String(page.created)} of the ${String(page.limit)} Workspaces an Owner may create; your personal Workspace does not count.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="/invitations" className={cn(buttonVariants({ variant: "outline" }))}>
            <MailIcon data-icon="inline-start" />
            Your invitations
          </a>
          {page.created < page.limit && (
            <ActionDialog
              trigger={{ children: "Create a Workspace", variant: "default", size: "default" }}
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
      </div>

      {page.workspaces.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="You belong to no Workspace"
          description="A Workspace holds the Projects its Members share. Create one, or accept an invitation to one."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {page.workspaces.map((workspace) => {
            const matched = agentsForWorkspace(workspace, agents);
            const pendingHere = workspace.invitations.filter(
              (inv) => inv.status === "pending",
            ).length;
            return (
              <section
                key={workspace.id}
                data-workspace={workspace.id}
                aria-labelledby={`${workspace.id}-name`}
                className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 text-card-foreground"
              >
                <div className="grid gap-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2
                        id={`${workspace.id}-name`}
                        className="text-base font-semibold tracking-tight wrap-anywhere"
                      >
                        {workspace.name}
                      </h2>
                      <p className="font-mono text-xs text-muted-foreground">{workspace.slug}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <WorkspaceRoleBadge role={workspace.role} />
                      {workspace.personal && <Badge variant="outline">Personal</Badge>}
                    </div>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Members</dt>
                      <dd className="font-medium text-foreground tabular-nums">
                        {workspace.members.length}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Projects</dt>
                      <dd className="flex items-center gap-1 font-medium text-foreground tabular-nums">
                        <FolderKanbanIcon className="size-3 text-muted-foreground" />
                        {workspace.projects.length}
                      </dd>
                    </div>
                    {agents !== undefined && (
                      <div>
                        <dt className="text-muted-foreground">Authorized Agents</dt>
                        <dd className="font-medium text-foreground tabular-nums">
                          {matched.length}
                        </dd>
                      </div>
                    )}
                    {pendingHere > 0 && (
                      <div>
                        <dt className="text-muted-foreground">Pending invites</dt>
                        <dd className="font-medium text-info tabular-nums">{pendingHere}</dd>
                      </div>
                    )}
                  </dl>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-between"
                  onClick={() => openWorkspace(workspace.id)}
                >
                  <span>Open Workspace</span>
                  <ChevronRightIcon data-icon="inline-end" />
                </Button>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
