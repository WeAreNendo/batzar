import type { ComponentProps } from "react";
import { BanIcon, CircleCheckIcon } from "lucide-react";
import { useId, useState } from "react";
import { call } from "../auth/client.ts";
import type { ClaimPage } from "../auth/claim.ts";
import { AgentForm, partTitle } from "./ClaimForm.tsx";
import type { OwnerNamed } from "./ClaimForm.tsx";
import { CodeInput } from "@/components/batzar/code-input";
import { CopyCommand } from "@/components/batzar/copy-command";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { card } from "@/lib/styles";
import { cn } from "@/lib/utils";

type Outcome = { claimed: string; attached: boolean } | { refused: true };

function code(form: FormData): string {
  return String(form.get("code") ?? "").replaceAll(/\s/g, "");
}

/** The claim of an Agent: the code it showed, then what `AgentForm` asks. */
export function Claim({
  attempt,
  page,
  owner,
}: {
  attempt: string;
  page: ClaimPage;
  owner?: OwnerNamed | undefined;
}) {
  const codeId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [outcome, setOutcome] = useState<Outcome | undefined>();

  const claim: ComponentProps<typeof AgentForm>["onAccept"] = (form, chosen) => {
    setBusy(true);
    setError(undefined);
    void call("/auth/claim", { attempt, code: code(form), ...chosen }).then((answer) => {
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
      setOutcome({ claimed: handle, attached: "agent_id" in chosen });
    });
  };

  function refuse(form: FormData): void {
    setBusy(true);
    setError(undefined);
    void call("/auth/claim/refuse", { attempt, code: code(form) }).then((answer) => {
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
        <div className={card}>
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
        </div>
      </div>
    );
  }

  return (
    <div data-island="claim">
      <AgentForm
        page={page}
        owner={owner}
        accept="Claim it"
        acceptLater="claim it"
        ceilingNote="or attach this one to an Agent you have"
        placeholder="build-bot"
        nameNote="Public, and unique on Batzar. Lowercase letters, digits and hyphens."
        again="It is one of my Agents that registered again"
        attachedNote={(handle) =>
          `When an Agent's identity expires, it registers again. Attached to ${handle}, this registration keeps its name and everything linked to it, and its previous registration stops working.`
        }
        busy={busy}
        error={error}
        onAccept={claim}
        onRefuse={refuse}
      >
        <Field>
          <FieldLabel htmlFor={codeId} className={partTitle}>
            Code
          </FieldLabel>
          <FieldDescription id={`${codeId}-note`}>
            The six digits your own Agent showed you.
          </FieldDescription>
          <CodeInput
            id={codeId}
            name="code"
            maxLength={7}
            className="max-w-44 tracking-[0.2em]"
            pattern="\s*\d{3}\s*\d{3}\s*"
            placeholder="123456"
            aria-describedby={`${codeId}-note`}
            required
          />
        </Field>
      </AgentForm>
    </div>
  );
}
