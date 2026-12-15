import type { ReactNode } from "react";
import { useId } from "react";
import type { ClaimPage } from "../auth/claim.ts";
import { BusyButton } from "@/components/batzar/busy-button";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Shared between Claim and MCP ClientConsent: identity choice, single-border card, and accept/refuse actions.

type Agents = ClaimPage["agents"];

/** One decision block of the form, on a card of its own. */
export function FormCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4 text-card-foreground sm:p-6">{children}</div>
  );
}

/** Why an Owner at the ceiling of Agents cannot add one; they may still attach `what` to one. */
export function ceilingReached(agents: Agents, what: string): string | undefined {
  return agents.count >= agents.limit
    ? `You already have ${agents.limit} Agents, the most one Owner may have. Revoke one you no longer use first, or attach ${what} to one of them.`
    : undefined;
}

/** Which Agent: a new one with its handle, or attaching to an existing Agent. */
export function AgentFields({
  agents,
  attached,
  onAttachTo,
  placeholder,
  handleNote,
  attachedNote,
}: {
  agents: Agents;
  attached: Agents["items"][number] | undefined;
  onAttachTo: (id: string) => void;
  placeholder: string;
  handleNote: string;
  attachedNote: (handle: string) => string;
}) {
  const id = useId();
  const choices = [
    { value: "", label: "A new Agent" },
    ...agents.items.map((agent) => ({ value: agent.id, label: `Attach to ${agent.handle}` })),
  ];
  return (
    <FieldSet className="min-w-0">
      <FieldLegend>Which Agent it is</FieldLegend>
      {agents.items.length === 0 ? null : (
        <Field>
          <FieldLabel htmlFor={`${id}-agent`}>Agent</FieldLabel>
          <Select<string>
            name="agent_id"
            value={attached?.id ?? ""}
            onValueChange={(chosen) => onAttachTo(chosen ?? "")}
            items={choices}
          >
            {/* A new Agent has the empty value, which is a choice here and not a placeholder. */}
            <SelectTrigger id={`${id}-agent`} className="w-full data-placeholder:text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {choices.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      {attached === undefined ? (
        <Field>
          <FieldLabel htmlFor={`${id}-handle`}>Handle</FieldLabel>
          <Input
            id={`${id}-handle`}
            name="handle"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={30}
            placeholder={placeholder}
            aria-describedby={`${id}-handle-note`}
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          <FieldDescription id={`${id}-handle-note`}>{handleNote}</FieldDescription>
        </Field>
      ) : (
        <FieldDescription>{attachedNote(attached.handle)}</FieldDescription>
      )}
      <FieldDescription className="tabular-nums">
        You have {agents.count} of the {agents.limit} Agents an Owner may have.
      </FieldDescription>
    </FieldSet>
  );
}

/** The accept and refuse actions, with live error/blocker announcement above them. */
export function Answers({
  accept,
  busy,
  blocked,
  error,
  onRefuse,
}: {
  accept: string;
  busy: boolean;
  blocked: string | undefined;
  error: string | undefined;
  onRefuse: (form: HTMLFormElement | null) => void;
}) {
  return (
    <div className="grid gap-3">
      {blocked === undefined ? null : <FieldError>{blocked}</FieldError>}
      {error === undefined ? null : <FieldError>{error}</FieldError>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <BusyButton
          type="submit"
          size="lg"
          busy={busy}
          disabled={blocked !== undefined}
          className="h-auto min-h-9 flex-1 px-4 whitespace-normal wrap-anywhere"
        >
          {accept}
        </BusyButton>
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="px-4"
          disabled={busy}
          onClick={(event) => onRefuse(event.currentTarget.closest("form"))}
        >
          Refuse
        </Button>
      </div>
    </div>
  );
}
