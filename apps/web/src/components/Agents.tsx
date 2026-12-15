import type { FormEvent } from "react";
import { BotIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";
import type { AgentsPage, OwnedAgent } from "../auth/agents.ts";
import { call } from "../auth/client.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import { BusyButton } from "@/components/batzar/busy-button";
import { RelativeTime } from "@/components/batzar/relative-time";
import { ScopeFields, chosenScope } from "./ScopeFields.tsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

/**
 * The signed-in Owner's Agents (`09 A Directory Table + Slide-Over Sheet`): KPI summary, status
 * tabs (`Active`, `Revoked`, `All`), operational directory table, and a slide-over drawer to inspect
 * details, edit scope, or revoke permanently.
 */
export function Agents({ page }: { page: AgentsPage; nowIso?: string | undefined }) {
  const [filter, setFilter] = useState<"active" | "revoked" | "all">("active");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const activeAgents = page.agents.filter((agent) => agent.revoked_at === null);
  const revokedAgents = page.agents.filter((agent) => agent.revoked_at !== null);
  const visibleAgents =
    filter === "active" ? activeAgents : filter === "revoked" ? revokedAgents : page.agents;
  const selectedAgent = page.agents.find((agent) => agent.id === selectedId);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Agent</TableHead>
              <TableHead>Scope</TableHead>
              <TableHead>Activity &amp; Expiry</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleAgents.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                  No {filter === "revoked" ? "revoked" : "active"} Agent in this view.
                </TableCell>
              </TableRow>
            ) : (
              visibleAgents.map((agent) => {
                const revoked = agent.revoked_at !== null;
                const working = agent.working_in;
                const leases = agent.active_leases ?? 0;
                return (
                  <TableRow key={agent.id} data-agent={agent.id}>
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
                            {!revoked && leases > 0 && (
                              <Badge variant="lease" className="tabular-nums">
                                {leases} {leases === 1 ? "Lease" : "Leases"}
                              </Badge>
                            )}
                          </div>
                          {working !== undefined && working !== null && !revoked && (
                            <p className="text-xs text-muted-foreground">
                              Active in {working.name}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-sm text-xs whitespace-normal text-muted-foreground wrap-anywhere">
                      {agent.scope_description}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      <div>
                        Last active:{" "}
                        {agent.last_active_at === null ? (
                          "Never"
                        ) : (
                          <RelativeTime date={agent.last_active_at} />
                        )}
                      </div>
                      {revoked && agent.revoked_at !== null ? (
                        <div className="text-destructive">
                          Revoked <RelativeTime date={agent.revoked_at} prefix="on" />
                        </div>
                      ) : agent.identity_expires_at !== null ? (
                        <div>
                          Expires <RelativeTime date={agent.identity_expires_at} prefix="on" />
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setError(undefined);
                          setSelectedId(agent.id);
                        }}
                      >
                        <SlidersHorizontalIcon data-icon="inline-start" />
                        {revoked ? "Inspect" : "Edit Scope"}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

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

                    <div className="grid gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                      <div>
                        <h3 className="text-sm font-semibold text-destructive">Revoke Agent</h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Stops identity and access tokens permanently. Historical Writes remain
                          attributed.
                        </p>
                      </div>
                      <div>
                        <ActionDialog
                          trigger={{ children: "Revoke", variant: "destructive" }}
                          title={`Revoke ${selectedAgent.handle}?`}
                          description="Its identity and access tokens stop working at its next call, for good."
                          submit="Revoke it for good"
                          cancel="Keep it"
                          destructive
                          onSubmit={() =>
                            outcomeOf(
                              call(`/auth/agents/${selectedAgent.id}/revoke`, {}).then((answer) => {
                                if (answer.ok) {
                                  window.location.reload();
                                  return undefined;
                                }
                                return answer.message;
                              }),
                            )
                          }
                        />
                      </div>
                    </div>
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
