import type { FormEvent } from "react";
import { useState } from "react";
import type { AgentsPage, OwnedAgent } from "../auth/agents.ts";
import { call } from "../auth/client.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import { ActorAvatar } from "@/components/batzar/actor-chip";
import { BusyButton } from "@/components/batzar/busy-button";
import { menuItem, MoreMenu } from "@/components/batzar/more-menu";
import { RelativeTime } from "@/components/batzar/relative-time";
import { chosenScope, isWider, ScopeFields } from "./ScopeFields.tsx";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** What an Agent reaches, in words: the places it writes in, and those it only reads. */
interface Reach {
  readonly writes: ReadonlyArray<string>;
  readonly reads: ReadonlyArray<string>;
}

/**
 * What the scope of an Agent gives it: its Workspaces, then the Projects whose own grant adds to
 * that of their Workspace, then writing in public Projects. A Workspace or Project the page does not
 * list, such as one the Owner left, is out of the Agent's reach and is left out.
 */
function reachOf({ scope }: OwnedAgent, page: AgentsPage): Reach {
  const given = new Map(scope.workspaces.map(({ id, access }) => [id, access]));
  const own = new Map(scope.projects.map(({ id, access }) => [id, access]));
  const reached = [
    ...page.workspaces.map(({ id, name }) => ({ name, access: given.get(id) ?? "none" })),
    ...page.projects.map(({ id, name, workspace_id: workspace }) => {
      const access = own.get(id) ?? "none";
      const inherited = given.get(workspace ?? "") ?? "none";
      return { name, access: isWider(access, inherited) ? access : "none" };
    }),
  ];
  const named = (wanted: "read" | "write") =>
    reached.flatMap(({ name, access }) => (access === wanted ? [name] : []));
  return {
    writes: [...named("write"), ...(scope.public_write ? ["public Projects"] : [])],
    reads: named("read"),
  };
}

const readOnly = (name: string) => `${name} (read only)`;

/** What an Agent reaches, as the column of the table says it. */
function reachColumn({ writes, reads }: Reach): string {
  return [...writes, ...reads.map(readOnly)].join(", ") || "Nothing yet";
}

const listed = new Intl.ListFormat("en", { type: "conjunction" });

/** What an Agent reaches, as a sentence, where there is no column to name it. */
function reachSentence({ writes, reads }: Reach): string {
  if (writes.length > 0) {
    return `Reads and writes in ${listed.format([...writes, ...reads.map(readOnly)])}`;
  }
  return reads.length > 0 ? `Only reads in ${listed.format(reads)}` : "Reaches nothing yet";
}

function held(agent: OwnedAgent): string {
  const leases = agent.active_leases ?? 0;
  return leases === 0 ? "No Task" : `${leases} ${leases === 1 ? "Task" : "Tasks"}`;
}

/** The access panel of an Agent: when its identity expires, and the settings of its scope. */
function AccessPanel({
  agent,
  page,
  busy,
  error,
  onSave,
}: {
  agent: OwnedAgent;
  page: AgentsPage;
  busy: boolean;
  error: string | undefined;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const expires = agent.identity_expires_at;
  const [now] = useState(() => Date.now());
  return (
    <>
      <SheetHeader className="p-5 sm:p-7">
        <SheetTitle className="pr-10 text-xl font-semibold wrap-anywhere">
          {agent.handle}
        </SheetTitle>
        {expires !== null && (
          <SheetDescription>
            Its identity {Date.parse(expires) > now ? "expires" : "expired"}{" "}
            <RelativeTime date={expires} prefix="on" />.
          </SheetDescription>
        )}
      </SheetHeader>
      <form onSubmit={onSave} className="grid gap-6 px-5 pb-8 sm:px-7">
        <ScopeFields
          key={agent.id}
          workspaces={page.workspaces}
          projects={page.projects}
          initial={agent.scope}
        />
        {error !== undefined && <FieldError>{error}</FieldError>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <BusyButton type="submit" busy={busy}>
            Save
          </BusyButton>
          <p className="text-sm text-muted-foreground">It applies on its next call.</p>
        </div>
      </form>
    </>
  );
}

const column = "hidden px-3 whitespace-normal @2xl:table-cell";

/**
 * The signed-in Owner's Agents: one table of what each holds, reaches and did last, and under it
 * those revoked, folded. The name of an Agent opens the panel of its access, and its menu the same
 * or its revocation, which asks first.
 */
export function Agents({ page }: { page: AgentsPage }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const active = page.agents.filter((agent) => agent.revoked_at === null);
  const revoked = page.agents.flatMap(({ id, handle, revoked_at: at }) =>
    at === null ? [] : [{ id, handle, at }],
  );
  const selectedAgent = active.find((agent) => agent.id === selectedId);
  const revokingAgent = active.find((agent) => agent.id === revokingId);

  function openAccess(agent: OwnedAgent): void {
    setError(undefined);
    setSelectedId(agent.id);
  }

  async function changeScope(agent: OwnedAgent, event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    const answer = await call(
      `/auth/agents/${agent.id}/scope`,
      chosenScope(form, page.workspaces, page.projects),
    );
    if (answer.ok) {
      window.location.reload();
      return;
    }
    setError(answer.message);
    setBusy(false);
  }

  return (
    <div data-island="agents" className="grid gap-4">
      {active.length > 0 && (
        <div className="@container overflow-hidden rounded-xl border bg-card text-card-foreground">
          <Table className="table-fixed">
            <TableHeader className="hidden @2xl:table-header-group">
              <TableRow className="hover:bg-transparent [&_th]:font-normal [&_th]:text-muted-foreground">
                <TableHead className="w-48 px-5">Agent</TableHead>
                <TableHead className="w-24 px-3">Holds</TableHead>
                <TableHead className="px-3">Reads and writes in</TableHead>
                <TableHead className="w-40 px-3 @4xl:w-72">Last active</TableHead>
                <TableHead className="w-14">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {active.map((agent) => {
                const reach = reachOf(agent, page);
                return (
                  <TableRow key={agent.id} data-agent={agent.id}>
                    <TableCell className="px-4 py-2.5 whitespace-normal @2xl:px-5">
                      <button
                        type="button"
                        onClick={() => openAccess(agent)}
                        className="flex max-w-full items-center gap-2 rounded-sm py-1 text-left text-base font-medium outline-none hover:underline hover:underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 @2xl:text-sm"
                      >
                        <ActorAvatar kind="agent" size="sm" />
                        <span className="min-w-0 wrap-anywhere">{agent.handle}</span>
                      </button>
                      <div className="grid gap-0.5 pb-1 text-muted-foreground @2xl:hidden">
                        <p>
                          {held(agent)},{" "}
                          {agent.last_active_at === null ? (
                            "never active"
                          ) : (
                            <>
                              last active <RelativeTime date={agent.last_active_at} short />
                            </>
                          )}
                        </p>
                        <p className="wrap-anywhere">{reachSentence(reach)}</p>
                      </div>
                    </TableCell>
                    <TableCell
                      className={`${column} tabular-nums ${(agent.active_leases ?? 0) === 0 ? "text-muted-foreground" : ""}`}
                    >
                      {held(agent)}
                    </TableCell>
                    <TableCell className={`${column} wrap-anywhere`}>
                      {reachColumn(reach)}
                    </TableCell>
                    <TableCell className={`${column} wrap-anywhere text-muted-foreground`}>
                      {agent.last_active_at === null ? (
                        "Never"
                      ) : (
                        <>
                          <RelativeTime date={agent.last_active_at} short />
                          {(agent.working_in ?? null) !== null && `, in ${agent.working_in?.name}`}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="w-14 px-2 text-right align-top @2xl:align-middle">
                      <MoreMenu label={`Actions for ${agent.handle}`}>
                        <DropdownMenuItem className={menuItem} onClick={() => openAccess(agent)}>
                          Change its access
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className={menuItem}
                          variant="destructive"
                          onClick={() => setRevokingId(agent.id)}
                        >
                          Revoke…
                        </DropdownMenuItem>
                      </MoreMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {revoked.length > 0 && (
        <details className="group">
          <summary className="w-fit cursor-pointer list-none rounded-sm py-1 text-sm font-medium text-muted-foreground underline-offset-4 outline-none select-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-3 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show revoked Agents</span>
            <span className="hidden group-open:inline">Hide revoked Agents</span>
          </summary>
          <ul
            aria-label="Revoked Agents"
            className="mt-2 divide-y rounded-xl border bg-card text-sm text-card-foreground"
          >
            {revoked.map(({ id, handle, at }) => (
              <li
                key={id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 @2xl:px-5"
              >
                <span className="min-w-0 font-medium wrap-anywhere">{handle}</span>
                <span className="text-muted-foreground">
                  Revoked <RelativeTime date={at} prefix="on" />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {revokingAgent !== undefined && (
        <ActionDialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setRevokingId(null);
            }
          }}
          title={`Revoke ${revokingAgent.handle}?`}
          description="Its identity and access tokens stop working at its next call, for good. What it wrote stays, under its handle."
          submit="Revoke it for good"
          cancel="Keep it"
          destructive
          onSubmit={() =>
            outcomeOf(
              call(`/auth/agents/${revokingAgent.id}/revoke`, {}).then((answer) => {
                if (answer.ok) {
                  window.location.reload();
                  return undefined;
                }
                return answer.message;
              }),
            )
          }
        />
      )}

      <Sheet
        open={selectedAgent !== undefined}
        onOpenChange={(next) => {
          if (!next && !busy) {
            setSelectedId(null);
            setError(undefined);
          }
        }}
      >
        <SheetContent
          side="right"
          className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[32.5rem]"
        >
          {selectedAgent !== undefined && (
            <AccessPanel
              agent={selectedAgent}
              page={page}
              busy={busy}
              error={error}
              onSave={(event) => void changeScope(selectedAgent, event)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
