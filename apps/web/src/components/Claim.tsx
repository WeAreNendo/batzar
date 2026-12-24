import type { FormEvent } from "react";
import { BanIcon, CircleCheckIcon, ShieldCheckIcon } from "lucide-react";
import { useId, useState } from "react";
import { call } from "../auth/client.ts";
import type { ClaimPage } from "../auth/claim.ts";
import { AgentFields, Answers, ceilingReached, FormCard } from "./ClaimForm.tsx";
import {
  chosenScope,
  ScopeAuthorityReceipt,
  ScopeFields,
  useScopeController,
} from "./ScopeFields.tsx";
import { CodeInput } from "@/components/batzar/code-input";
import { CopyCommand } from "@/components/batzar/copy-command";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

type Outcome = { claimed: string; attached: boolean } | { refused: true };

function code(form: FormData): string {
  return String(form.get("code") ?? "").replaceAll(/\s/g, "");
}

/**
 * The claim workbench (`10 B Split Workbench + Authority Receipt`): code + identity + scope on the
 * left, sticky live Authority Receipt + accept/refuse controls on the right. Defaults to nothing
 * granted for new Agents; loads existing scope when attaching to an Agent whose key expired.
 */
export function Claim({
  attempt,
  page,
  owner,
}: {
  attempt: string;
  page: ClaimPage;
  owner?: { readonly name: string; readonly email: string } | undefined;
}) {
  const codeId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [outcome, setOutcome] = useState<Outcome | undefined>();
  const [attachTo, setAttachTo] = useState("");
  const attached = page.agents.items.find((agent) => agent.id === attachTo);
  const scopeController = useScopeController(page.workspaces, page.projects, attached?.scope);

  function selectAgent(nextId: string): void {
    setAttachTo(nextId);
    const nextAgent = page.agents.items.find((agent) => agent.id === nextId);
    scopeController.reset(nextAgent?.scope);
  }

  function claim(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    void call("/auth/claim", {
      attempt,
      code: code(form),
      ...(attached === undefined
        ? { handle: String(form.get("handle") ?? "").trim() }
        : { agent_id: attached.id }),
      ...chosenScope(form, page.workspaces, page.projects),
    }).then((answer) => {
      setBusy(false);
      if (!answer.ok) {
        setError(answer.message);
        return;
      }
      const handle =
        typeof answer.body === "object" &&
        answer.body !== null &&
        "handle" in answer.body &&
        typeof answer.body.handle === "string"
          ? answer.body.handle
          : "";
      setOutcome({ claimed: handle, attached: attached !== undefined });
    });
  }

  function refuse(form: HTMLFormElement | null): void {
    if (form === null) {
      return;
    }
    setBusy(true);
    setError(undefined);
    void call("/auth/claim/refuse", { attempt, code: code(new FormData(form)) }).then((answer) => {
      setBusy(false);
      if (answer.ok) {
        setOutcome({ refused: true });
      } else {
        setError(answer.message);
      }
    });
  }

  if (outcome !== undefined) {
    return (
      <div data-island="claim" className="max-w-2xl">
        <FormCard>
          {"claimed" in outcome ? (
            <div className="grid gap-4">
              <div className="flex gap-3">
                <CircleCheckIcon
                  className="mt-0.5 size-5 shrink-0 text-success"
                  aria-hidden="true"
                />
                <p role="status" className="min-w-0 text-sm leading-relaxed">
                  {outcome.attached ? "You attached this registration to " : "You claimed "}
                  <strong className="font-semibold">{outcome.claimed}</strong>. The Agent learns it
                  within seconds, and <code className="font-mono text-[0.9em]">batzar whoami</code>{" "}
                  now shows you as its Owner and what it may reach.
                  {outcome.attached ? " Its previous registration no longer works." : ""}
                </p>
              </div>
              <CopyCommand command="batzar whoami" />
              <div className="flex flex-wrap gap-2">
                <a href="/agents" className={cn(buttonVariants({ size: "sm" }))}>
                  View Agents
                </a>
                <a href="/home" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  Go to Home
                </a>
              </div>
            </div>
          ) : (
            <div className="flex gap-3">
              <BanIcon
                className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <p role="status" className="text-sm leading-relaxed">
                You refused the claim. The Agent learns it, and was not claimed.
              </p>
            </div>
          )}
        </FormCard>
      </div>
    );
  }

  return (
    <div data-island="claim">
      <form
        onSubmit={claim}
        className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start"
      >
        <div className="grid min-w-0 gap-4">
          <FormCard>
            <div className="grid gap-6">
              <Field>
                <FieldLabel htmlFor={codeId} className="text-base">
                  Code
                </FieldLabel>
                <FieldDescription id={`${codeId}-note`}>
                  The six digits your Agent showed you. Claim it only if they came from your own
                  Agent.
                </FieldDescription>
                <CodeInput
                  id={codeId}
                  name="code"
                  maxLength={7}
                  className="max-w-48 tracking-[0.2em]"
                  pattern="\s*\d{3}\s*\d{3}\s*"
                  placeholder="123456"
                  aria-describedby={`${codeId}-note`}
                  required
                />
              </Field>
              <div className="border-t pt-5">
                <AgentFields
                  agents={page.agents}
                  attached={attached}
                  onAttachTo={selectAgent}
                  placeholder="build-bot"
                  handleNote="Its public name, unique on Batzar: lowercase letters, digits and inner hyphens."
                  attachedNote={(handle) =>
                    `When an Agent's identity expires, it registers again. Attached to ${handle}, this registration keeps its handle and everything linked to it, and its previous registration stops working.`
                  }
                />
              </div>
            </div>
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

        <aside className="grid min-w-0 grid-cols-1 gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-5 lg:sticky lg:top-6">
          <div className="flex items-start gap-2.5 border-b pb-3 text-xs text-muted-foreground">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium text-foreground">Authority receipt</p>
              {owner !== undefined && (
                <p className="truncate">
                  Accountable Owner: {owner.name || owner.email} ({owner.email})
                </p>
              )}
              <p>
                {attached === undefined
                  ? "New Agent registration"
                  : `Attaching to ${attached.handle}`}
              </p>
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
              accept={attached === undefined ? "Claim this Agent" : `Attach to ${attached.handle}`}
              busy={busy}
              blocked={
                attached === undefined
                  ? ceilingReached(page.agents, "this registration")
                  : undefined
              }
              error={error}
              onRefuse={refuse}
            />
          </div>
        </aside>
      </form>
    </div>
  );
}
