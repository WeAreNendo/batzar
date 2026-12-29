import type { FormEvent } from "react";
import {
  BotIcon,
  BuildingIcon,
  EllipsisIcon,
  FolderIcon,
  GlobeIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type { AgentsPage, OwnedAgent } from "../auth/agents.ts";
import type { Scope } from "../auth/claim.ts";
import { call } from "../auth/client.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import { BusyButton } from "@/components/batzar/busy-button";
import { RelativeTime } from "@/components/batzar/relative-time";
import { ScopeFields, chosenScope } from "./ScopeFields.tsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compactId } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A Workspace or a Project as the page names it. */
interface Named {
  readonly id: string;
  readonly name: string;
}

/**
 * What an Agent's scope grants, a pill for each Workspace and Project with its write level, and
 * one for public writing when allowed. A Workspace or Project the page does not name, such as one
 * the Owner left, shows its identifier's end.
 */
export function ScopePills({
  scope,
  workspaces,
  projects,
}: {
  scope: Scope;
  workspaces: ReadonlyArray<Named>;
  projects: ReadonlyArray<Named>;
}) {
  const pills = [
    ...scope.workspaces.map((grant) => ({
      ...grant,
      kind: "Workspace",
      Icon: BuildingIcon,
      name: workspaces.find((each) => each.id === grant.id)?.name ?? compactId(grant.id),
    })),
    ...scope.projects.map((grant) => ({
      ...grant,
      kind: "Project",
      Icon: FolderIcon,
      name: projects.find((each) => each.id === grant.id)?.name ?? compactId(grant.id),
    })),
  ];
  if (pills.length === 0 && !scope.public_write) {
    return <span className="text-xs text-muted-foreground">No access</span>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Scope">
      {pills.map(({ id, kind, Icon, name, access }) => (
        <li key={`${kind}-${id}`} className="max-w-full">
          <Badge
            variant={access === "write" ? "info" : "outline"}
            title={`${kind} ${name}: ${access === "write" ? "read and write" : "read only"}`}
            className="max-w-full"
          >
            <Icon data-icon="inline-start" aria-label={kind} />
            <span className="truncate">{name}</span>
            <span className="opacity-70">· {access}</span>
          </Badge>
        </li>
      ))}
      {scope.public_write && (
        <li>
          <Badge variant="lease" title="May write in public Projects it is not a Member of">
            <GlobeIcon data-icon="inline-start" aria-hidden="true" />
            Public writing
          </Badge>
        </li>
      )}
    </ul>
  );
}

/**
 * The signed-in Owner's Agents (`09 A Directory Table + Slide-Over Sheet`): status tabs (`Active`,
 * `Revoked`, `All`), a table of the Agents with their scope as pills, their last activity and the
 * Leases they hold, and a row menu that opens the slide-over drawer to change the scope, or asks to
 * confirm a revocation.
 */
export function Agents({ page }: { page: AgentsPage; nowIso?: string | undefined }) {
  const [filter, setFilter] = useState<"active" | "revoked" | "all">("active");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const activeAgents = page.agents.filter((agent) => agent.revoked_at === null);
  const revokedAgents = page.agents.filter((agent) => agent.revoked_at !== null);
  const visibleAgents =
    filter === "active" ? activeAgents : filter === "revoked" ? revokedAgents : page.agents;
  const selectedAgent = page.agents.find((agent) => agent.id === selectedId);
  const revokingAgent = page.agents.find((agent) => agent.id === revokingId);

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
    <div data-island="agents" className="grid gap-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <Tabs
          value={filter}
          onValueChange={(value: unknown) => {
            if (value === "active" || value === "revoked" || value === "all") {
              setFilter(value);
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="active">Active ({activeAgents.length})</TabsTrigger>
            <TabsTrigger value="revoked">Revoked ({revokedAgents.length})</TabsTrigger>
            <TabsTrigger value="all">All ({page.agents.length})</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
          <span>
            Slots: <strong className="text-foreground">{page.count}</strong> / {page.limit}
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead>Agent</TableHead>
              <TableHead>Scope</TableHead>
              <TableHead>Last active</TableHead>
              <TableHead className="text-right">Leases</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleAgents.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  No {filter === "revoked" ? "revoked" : "active"} Agent in this view.
                </TableCell>
              </TableRow>
            ) : (
              visibleAgents.map((agent) => {
                const revoked = agent.revoked_at !== null;
                const working = agent.working_in;
                const leases = agent.active_leases ?? 0;
                return (
                  <TableRow
                    key={agent.id}
                    id={agent.id}
                    data-agent={agent.id}
                    className="scroll-mt-20 target:bg-accent"
                  >
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-md border",
                            revoked
                              ? "border-border bg-muted text-muted-foreground"
                              : "border-info/30 bg-info/12 text-info",
                          )}
                        >
                          <BotIcon className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "font-medium wrap-anywhere",
                                revoked && "text-muted-foreground",
                              )}
                            >
                              {agent.handle}
                            </span>
                            {revoked && <Badge variant="destructive">Revoked</Badge>}
                          </div>
                          {working !== undefined && working !== null && !revoked && (
                            <p className="text-xs text-muted-foreground">
                              Active in {working.name}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell label="Scope" className="max-w-md whitespace-normal">
                      <ScopePills
                        scope={agent.scope}
                        workspaces={page.workspaces}
                        projects={page.projects}
                      />
                    </TableCell>
                    <TableCell
                      label="Last active"
                      className="text-xs text-muted-foreground tabular-nums"
                    >
                      {revoked && agent.revoked_at !== null ? (
                        <span className="text-destructive">
                          Revoked <RelativeTime date={agent.revoked_at} prefix="on" />
                        </span>
                      ) : agent.last_active_at === null ? (
                        "Never"
                      ) : (
                        <RelativeTime date={agent.last_active_at} />
                      )}
                    </TableCell>
                    <TableCell label="Leases" className="text-right text-xs tabular-nums">
                      {revoked ? (
                        <span className="text-muted-foreground">—</span>
                      ) : leases > 0 ? (
                        <Badge variant="lease">{leases}</Badge>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell actions className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Actions for ${agent.handle}`}
                            />
                          }
                        >
                          <EllipsisIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem
                            onClick={() => {
                              setError(undefined);
                              setSelectedId(agent.id);
                            }}
                          >
                            <SlidersHorizontalIcon />
                            {revoked ? "Inspect" : "Change scope"}
                          </DropdownMenuItem>
                          {!revoked && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => setRevokingId(agent.id)}
                              >
                                <Trash2Icon />
                                Revoke…
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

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
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          {selectedAgent !== undefined && (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <SheetTitle className="wrap-anywhere">{selectedAgent.handle}</SheetTitle>
                  <Badge variant={selectedAgent.revoked_at !== null ? "destructive" : "success"}>
                    {selectedAgent.revoked_at !== null ? "Revoked" : "Active"}
                  </Badge>
                  <span
                    title={selectedAgent.id}
                    className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                  >
                    {compactId(selectedAgent.id)}
                  </span>
                </div>
                <SheetDescription>{selectedAgent.scope_description}</SheetDescription>
              </SheetHeader>

              <div className="grid gap-6 px-4 pb-8">
                <dl className="grid gap-3 rounded-xl border bg-muted/30 p-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Last active</dt>
                    <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                      {selectedAgent.last_active_at === null ? (
                        "Never"
                      ) : (
                        <RelativeTime date={selectedAgent.last_active_at} />
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Identity expires</dt>
                    <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                      {selectedAgent.identity_expires_at === null ? (
                        "Unknown"
                      ) : (
                        <RelativeTime date={selectedAgent.identity_expires_at} />
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Created</dt>
                    <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                      <RelativeTime date={selectedAgent.created_at} />
                    </dd>
                  </div>
                </dl>

                {selectedAgent.revoked_at === null ? (
                  <>
                    <form
                      onSubmit={(event) => void changeScope(selectedAgent, event)}
                      className="grid gap-5 border-t pt-5"
                    >
                      <ScopeFields
                        key={selectedAgent.id}
                        workspaces={page.workspaces}
                        projects={page.projects}
                        initial={selectedAgent.scope}
                      />
                      {error !== undefined && <FieldError>{error}</FieldError>}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <BusyButton type="submit" busy={busy}>
                          Save the scope
                        </BusyButton>
                        <p className="text-xs text-muted-foreground">
                          Applies on the Agent&apos;s next call.
                        </p>
                      </div>
                    </form>
                  </>
                ) : (
                  <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                    Revoked <RelativeTime date={selectedAgent.revoked_at} prefix="on" />. Its
                    historical Messages remain readable.
                  </p>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
