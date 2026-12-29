import type { FormEvent } from "react";
import { ChevronDownIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { OwnedAgent } from "../auth/agents.ts";
import { call, change } from "../auth/client.ts";
import { limitFields } from "../auth/settings.ts";
import type { LimitName } from "../auth/settings.ts";
import {
  isOnlyOwner,
  mayChangeRole,
  mayInvite,
  mayRename,
  removableMembers,
  workspaceRoles,
} from "../auth/workspaces.ts";
import type { ListedWorkspace, SentInvitation, WorkspaceRole } from "../auth/workspaces.ts";
import {
  addressOf,
  agentsIn,
  namesOf,
  roleInWords,
  roleLabel,
  slugPattern,
  text,
  workspaceTabs,
} from "./Workspaces.tsx";
import type { WorkspaceTab } from "./Workspaces.tsx";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import type { Outcome } from "@/components/batzar/action-dialog";
import { BusyButton } from "@/components/batzar/busy-button";
import { RelativeTime } from "@/components/batzar/relative-time";
import { SettingsSection } from "@/components/batzar/settings-section";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatRelativeDays, pluralWord } from "@/lib/format";
import { rowLink, rows, textLink } from "@/lib/styles";
import { cn } from "@/lib/utils";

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

/** What a past invitation came to; its address is erased. */
function invitationTitle(workspace: ListedWorkspace, invitation: SentInvitation): string {
  if (invitation.status === "accepted") {
    const name = workspace.members.find((member) => member.owner_id === invitation.member_id)?.name;
    return `Accepted by ${name === undefined || name === "" ? "an Owner" : name}`;
  }
  return `An invitation ${invitation.status}`;
}

function InvitationDates({ invitation }: { invitation: SentInvitation }) {
  const by = invitation.inviter_name === "" ? "an Owner" : invitation.inviter_name;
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

const heading = "text-lg font-semibold tracking-tight";
const quietLink =
  "rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-2.5";
const row = "flex min-h-13 items-center justify-between gap-3 px-4 py-2.5 sm:px-5";

function OverviewTab({
  workspace,
  agents,
}: {
  workspace: ListedWorkspace;
  agents: ReadonlyArray<OwnedAgent> | undefined;
}) {
  const here = agents === undefined ? undefined : agentsIn(workspace, agents);
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section className="grid min-w-0 content-start gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={heading}>Projects</h2>
          {/* Opens the dialog of the page, with this Workspace chosen; any Member may create one. */}
          <a href={`/projects/new?w=${workspace.slug}`} data-opens="project" className={quietLink}>
            New Project
          </a>
        </div>
        {workspace.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No Project yet.</p>
        ) : (
          <ul className={cn(rows, "text-sm")}>
            {workspace.projects.map((project) => (
              <li key={project.id} className={cn(row, "relative hover:bg-muted/50")}>
                <a href={`/projects/${project.id}`} className={rowLink}>
                  {project.name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {here !== undefined && (
        <section className="grid min-w-0 content-start gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={heading}>Your Agents here</h2>
            <a href="/agents" className={quietLink}>
              Change their access
            </a>
          </div>
          {here.length === 0 ? (
            <p className="text-sm text-muted-foreground">None of your Agents may work here yet.</p>
          ) : (
            <ul className={cn(rows, "text-sm")}>
              {here.map(({ agent, access }) => (
                <li key={agent.id} className={row}>
                  <span className="min-w-0 wrap-anywhere">{agent.handle}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {access === "write" ? "Read and write" : "Read only"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** What giving `owner`, or replacing it by another role, changes for the Member. */
const roleConsequence: Record<WorkspaceRole, string> = {
  owner:
    "An owner can change every setting, invite and remove Members, and change roles, yours included.",
  admin:
    "They stop changing roles and removing owners. As an admin, they still invite and remove Members, rename the Workspace and set its limits.",
  member:
    "They stop changing roles, inviting and removing Members, renaming the Workspace and setting its limits. As a member, they still work in its Projects.",
};

/**
 * A Member: their name, their role, which an `owner` of the Workspace picks for the others (issue
 * #410), and their removal in a menu. Between `member` and `admin`, a role is saved at once and the
 * row says so; giving or withdrawing `owner` asks first, with what that role allows.
 */
function MemberRow({
  workspace,
  member,
  you,
  picks,
  removable,
}: {
  workspace: ListedWorkspace;
  member: ListedWorkspace["members"][number];
  /** Whether they are the signed-in Owner. */
  you: boolean;
  /** Whether the signed-in Owner picks their role. */
  picks: boolean;
  removable: boolean;
}) {
  const [role, setRole] = useState(member.role);
  const [asked, setAsked] = useState<WorkspaceRole>("member");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState(false);
  const name = shownName(member.name);
  const address = `/auth/workspaces/${workspace.id}/members/${member.owner_id}`;

  async function pick(value: string): Promise<void> {
    const picked = workspaceRoles.find((known) => known.value === value)?.value;
    if (picked === undefined || picked === role || busy) {
      return;
    }
    setError(undefined);
    setSaved(false);
    setAsked(picked);
    if (picked === "owner" || role === "owner") {
      setAsking(true);
      return;
    }
    setBusy(true);
    const answer = await call(`${address}/role`, { role: picked });
    setBusy(false);
    if (answer.ok) {
      setRole(picked);
      setSaved(true);
    } else {
      setError(answer.message);
    }
  }

  const toOwner = asked === "owner";
  return (
    <li data-member={member.owner_id} className="px-4 py-2.5 sm:px-5">
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-20 wrap-anywhere">
          <span className="font-medium">{shownName(member.name, "An Owner with no name")}</span>
          {you && <span className="text-muted-foreground"> (you)</span>}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {picks ? (
            <NativeSelect
              className="w-28 shrink-0"
              aria-label={`Role of ${name}`}
              aria-busy={busy || undefined}
              value={asking || busy ? asked : role}
              onChange={(event) => void pick(event.target.value)}
            >
              {workspaceRoles.map(({ value, label }) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <span className="shrink-0">{roleLabel(role)}</span>
          )}
          {removable && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="-mr-2 shrink-0 text-muted-foreground"
                    aria-label={`More actions for ${name}`}
                  />
                }
              >
                <EllipsisIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  variant="destructive"
                  className="pointer-coarse:min-h-11"
                  onClick={() => setRemoving(true)}
                >
                  Remove from Workspace…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      {error !== undefined && <FieldError>{error}</FieldError>}
      <p role="status" className="text-muted-foreground">
        {saved &&
          `Saved. ${shownName(member.name, "They")} ${member.name === "" ? "are" : "is"} now ${roleInWords(role)}.`}
      </p>
      <ActionDialog
        open={asking}
        onOpenChange={setAsking}
        title={toOwner ? `Make ${name} an owner?` : `Withdraw the owner role from ${name}?`}
        description={roleConsequence[asked]}
        submit={toOwner ? "Make owner" : "Withdraw the owner role"}
        onSubmit={() => outcomeOf(change(`${address}/role`, { role: asked }))}
      />
      <ActionDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`Remove ${name} from ${workspace.name}?`}
        description="From that moment, they and their Agents reach none of its Projects: the Leases their Agents hold there end, their grants of the Workspace leave their Agents, and the Workspace's owners maintain the Projects that they alone maintained. What they wrote stays."
        submit="Remove the Member"
        destructive
        onSubmit={() => outcomeOf(change(`${address}/remove`, {}))}
      />
    </li>
  );
}

/** An invitation that awaits its answer, among the Members it would join. */
function PendingRow({
  workspace,
  invitation,
  now,
}: {
  workspace: ListedWorkspace;
  invitation: SentInvitation;
  now: Date;
}) {
  const email = invitation.email ?? "this address";
  return (
    <li
      data-invitation={invitation.id}
      data-status={invitation.status}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:px-5"
    >
      <div className="min-w-0 flex-1 basis-40">
        <p className="wrap-anywhere">{email}</p>
        <p className="text-muted-foreground">
          {`Invited, ${formatRelativeDays(invitation.expires_at, now).toLowerCase()}.`}
        </p>
      </div>
      <ActionDialog
        trigger={{ children: "Withdraw", "aria-label": `Withdraw the invitation to ${email}` }}
        title={`Withdraw invitation to ${email}?`}
        description="They will no longer be able to join using this invitation link."
        submit="Withdraw invitation"
        onSubmit={() =>
          outcomeOf(
            change(`/auth/workspaces/${workspace.id}/invitations/${invitation.id}/withdraw`, {}),
          )
        }
      />
    </li>
  );
}

function MembersTab({
  workspace,
  ownerId,
  now,
}: {
  workspace: ListedWorkspace;
  ownerId: string;
  now: Date;
}) {
  const invites = mayInvite(workspace);
  const removable = new Set(removableMembers(workspace, ownerId));
  const pending = workspace.invitations.filter((each) => each.status === "pending");
  const past = workspace.invitations.filter((each) => each.status !== "pending");

  return (
    <section className="grid gap-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className={heading}>Members</h2>
        {invites && (
          <ActionDialog
            trigger={{
              children: (
                <>
                  <PlusIcon data-icon="inline-start" />
                  Invite
                </>
              ),
              variant: "default",
              size: "default",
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
                aria-describedby="invited-email-note"
              />
              <FieldDescription id="invited-email-note">
                Kept only while the invitation is pending, and erased once it is accepted, declined,
                withdrawn or expired.
              </FieldDescription>
            </Field>
          </ActionDialog>
        )}
      </div>

      <ul className={cn(rows, "text-sm")}>
        {workspace.members.map((member) => (
          <MemberRow
            key={member.owner_id}
            workspace={workspace}
            member={member}
            you={member.owner_id === ownerId}
            picks={mayChangeRole(workspace, ownerId, member.owner_id)}
            removable={removable.has(member.owner_id)}
          />
        ))}
        {invites &&
          pending.map((invitation) => (
            <PendingRow
              key={invitation.id}
              workspace={workspace}
              invitation={invitation}
              now={now}
            />
          ))}
      </ul>

      {invites && past.length > 0 && (
        <details className="group text-sm text-muted-foreground">
          <summary className="inline-flex min-h-7 cursor-pointer list-none items-center gap-1 rounded-sm font-medium outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
            {pluralWord(past.length, "past invitation")}
            <ChevronDownIcon className="size-4 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className={cn(rows, "mt-2")}>
            {past.map((invitation) => (
              <li
                key={invitation.id}
                data-invitation={invitation.id}
                data-status={invitation.status}
                className="px-4 py-2.5 sm:px-5"
              >
                <p>{invitationTitle(workspace, invitation)}</p>
                <p className="text-muted-foreground">
                  <InvitationDates invitation={invitation} />
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function SettingsTab({ workspace }: { workspace: ListedWorkspace }) {
  const [identityBusy, setIdentityBusy] = useState(false);
  const [identityError, setIdentityError] = useState<string | undefined>();
  const [limitsBusy, setLimitsBusy] = useState(false);
  const [limitsError, setLimitsError] = useState<string | undefined>();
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

  async function saveLimits(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (limitsBusy) {
      return;
    }
    const form = new FormData(event.currentTarget);
    setLimitsBusy(true);
    setLimitsError(undefined);
    const refusal = await change(
      `/auth/workspaces/${workspace.id}/limits`,
      workspaceLimitsOf(form),
    );
    if (refusal !== undefined) {
      setLimitsError(refusal);
      setLimitsBusy(false);
    }
  }

  return (
    <div>
      <SettingsSection title="Name" description="Changing the address frees the old one at once.">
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
                <FieldLabel htmlFor="detail-ws-slug">Address</FieldLabel>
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
              <BusyButton
                type="submit"
                variant="outline"
                busy={identityBusy}
                aria-label="Save the name and address"
              >
                Save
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
              <dt className="text-xs text-muted-foreground">Address</dt>
              <dd className="mt-0.5 font-mono text-xs">{workspace.slug}</dd>
            </div>
          </dl>
        )}
      </SettingsSection>

      <SettingsSection
        title="Limits of its Projects"
        description="A Project uses these unless its Maintainers set others."
      >
        {canEdit ? (
          <form onSubmit={(event) => void saveLimits(event)} className="grid gap-4">
            <FieldGroup>
              {limitFields.map(({ name, label }) => {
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
                      {`From ${limit.floor} to ${limit.ceiling}. Empty means ${limit.default}.`}
                    </FieldDescription>
                  </Field>
                );
              })}
            </FieldGroup>
            {limitsError !== undefined && <FieldError>{limitsError}</FieldError>}
            <div>
              <BusyButton
                type="submit"
                variant="outline"
                busy={limitsBusy}
                aria-label="Save the limits"
              >
                Save
              </BusyButton>
            </div>
          </form>
        ) : (
          <dl className="limits grid gap-4 sm:grid-cols-3">
            {limitFields.map(({ name, label }) => {
              const limit = workspace.limits[name];
              return (
                <div key={name} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="order-first text-lg font-semibold tabular-nums">
                    {limit.value ?? limit.default}
                  </dd>
                  <dd className="text-xs leading-relaxed text-muted-foreground">
                    {limit.value === null ? "The default" : "Set for this Workspace"}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </SettingsSection>

      {!workspace.personal && (
        <SettingsSection
          title="Leave"
          description="You and your Agents stop reaching its Projects at once."
        >
          {isOnlyOwner(workspace) ? (
            <p className="text-sm leading-relaxed">
              You are its only owner. Before you leave,{" "}
              <a
                href={addressOf({ workspaceId: workspace.id, tab: "members" }, [workspace])}
                className={textLink}
              >
                make another Member an owner
              </a>
              .
            </p>
          ) : (
            <ActionDialog
              trigger={{
                children: "Leave…",
                size: "default",
                className: "text-destructive hover:text-destructive",
              }}
              title={`Leave ${workspace.name}?`}
              description="You and your Agents stop reaching its Projects at once, and the Leases your Agents hold there end. Joining it again takes a new invitation."
              submit="Leave the Workspace"
              destructive
              onSubmit={() => outcomeOf(change(`/auth/workspaces/${workspace.id}/leave`, {}))}
            />
          )}
        </SettingsSection>
      )}
    </div>
  );
}

/**
 * One of the signed-in Owner's Workspaces (issue #427), under its name, which the page gives as its
 * title: what it holds, who is in it, and its settings, each in a tab that the address names.
 */
export function WorkspaceDetail({
  workspace,
  ownerId,
  agents,
  initialTab,
  now,
}: {
  workspace: ListedWorkspace;
  ownerId: string;
  /** The Owner's Agents, or nothing when the API could not say. */
  agents?: ReadonlyArray<OwnedAgent> | undefined;
  initialTab: WorkspaceTab;
  /** When the page was rendered, so that the server and the browser agree. */
  now: string;
}) {
  const [tab, setTab] = useState(initialTab);

  /** Shows a tab, and writes it in the address, for a reload or a shared link. */
  function show(value: unknown): void {
    const next = workspaceTabs.find((each) => each === value);
    if (next !== undefined) {
      const view = { workspaceId: workspace.id, tab: next };
      window.history.replaceState(null, "", addressOf(view, [workspace]));
      setTab(next);
    }
  }

  return (
    <Tabs value={tab} onValueChange={show} className="gap-6">
      <div className="border-b">
        <TabsList variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview">
        <OverviewTab workspace={workspace} agents={agents} />
      </TabsContent>
      <TabsContent value="members" keepMounted>
        <MembersTab workspace={workspace} ownerId={ownerId} now={new Date(now)} />
      </TabsContent>
      <TabsContent
        value="settings"
        keepMounted
        className="[&_section:first-child]:border-t-0 [&_section:first-child]:pt-2"
      >
        <SettingsTab workspace={workspace} />
      </TabsContent>
    </Tabs>
  );
}
