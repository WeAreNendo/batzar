import type { FormEvent } from "react";
import { ShieldCheckIcon } from "lucide-react";
import { useState } from "react";
import { call } from "../auth/client.ts";
import type { ClientConsentPage } from "../auth/claim.ts";
import { AgentFields, Answers, ceilingReached, FormCard } from "./ClaimForm.tsx";
import {
  chosenScope,
  ScopeAuthorityReceipt,
  ScopeFields,
  useScopeController,
} from "./ScopeFields.tsx";

function redirectOf(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "redirect_to" in body &&
    typeof body.redirect_to === "string"
    ? body.redirect_to
    : undefined;
}

/**
 * MCP client consent screen (`10 B Split Workbench + Authority Receipt`): identity + scope on the
 * left, live Authority Receipt + Connect/Refuse actions on the sticky right rail.
 */
export function ClientConsent({
  query,
  page,
  owner,
}: {
  query: string;
  page: ClientConsentPage;
  owner?: { readonly name: string; readonly email: string } | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [attachTo, setAttachTo] = useState("");
  const attached = page.agents.items.find((agent) => agent.id === attachTo);
  const scopeController = useScopeController(page.workspaces, page.projects, attached?.scope);

  function selectAgent(nextId: string): void {
    setAttachTo(nextId);
    const nextAgent = page.agents.items.find((agent) => agent.id === nextId);
    scopeController.reset(nextAgent?.scope);
  }

  function follow(path: string, body: unknown): void {
    setBusy(true);
    setError(undefined);
    void call(path, body).then((answer) => {
      const target = answer.ok ? redirectOf(answer.body) : undefined;
      if (target !== undefined) {
        window.location.assign(target);
        return;
      }
      setBusy(false);
      setError(answer.ok ? "Something went wrong. Try again." : answer.message);
    });
  }

  function consent(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    follow("/auth/claim/client", {
      oauth_query: query,
      ...(attached === undefined
        ? { handle: String(form.get("handle") ?? "").trim() }
        : { agent_id: attached.id }),
      ...chosenScope(form, page.workspaces, page.projects),
    });
  }

  const name = page.client.name ?? page.client.id;
  return (
    <div data-island="client-consent">
      <form
        onSubmit={consent}
        className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start"
      >
        <div className="grid min-w-0 gap-4">
          <FormCard>
            <AgentFields
              agents={page.agents}
              attached={attached}
              onAttachTo={selectAgent}
              placeholder="chat-bot"
              handleNote={`The public name of the Agent ${name} acts as, unique on Batzar: lowercase letters, digits and inner hyphens.`}
              attachedNote={(handle) =>
                `Attached to ${handle}, ${name} keeps its handle and everything linked to it, and whatever acted as ${handle} before stops working.`
              }
            />
          </FormCard>
          <FormCard>
            <ScopeFields
              workspaces={page.workspaces}
              projects={page.projects}
              controller={scopeController}
              hideSummary
            />
          </FormCard>
        </div>

        <aside className="grid gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-5 lg:sticky lg:top-6">
          <div className="flex items-start gap-2.5 border-b pb-3 text-xs text-muted-foreground">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium text-foreground">Client authorization receipt</p>
              {owner !== undefined && (
                <p className="truncate">
                  Accountable Owner: {owner.name || owner.email} ({owner.email})
                </p>
              )}
              <p className="truncate font-mono">{page.client.redirect_host}</p>
            </div>
          </div>
          <ScopeAuthorityReceipt
            workspaces={page.workspaces}
            projects={page.projects}
            state={scopeController.state}
            className="text-sm"
          />
          <div className="border-t pt-4">
            <Answers
              accept={attached === undefined ? `Connect ${name}` : `Attach to ${attached.handle}`}
              busy={busy}
              blocked={
                attached === undefined ? ceilingReached(page.agents, "the client") : undefined
              }
              error={error}
              onRefuse={() => follow("/auth/claim/client/refuse", { oauth_query: query })}
            />
          </div>
        </aside>
      </form>
    </div>
  );
}
