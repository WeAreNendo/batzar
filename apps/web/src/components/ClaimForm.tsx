import type { ReactNode } from "react";
import { useId, useState } from "react";
import type { ClaimPage, Scope } from "../auth/claim.ts";
import { chosenScope, ScopeFields, ScopeSummary, useScopeController } from "./ScopeFields.tsx";
import { BusyButton } from "@/components/batzar/busy-button";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { quietLink } from "@/lib/styles";
import { cn } from "@/lib/utils";

// Shared between Claim and MCP ClientConsent: which Agent it is, what it may reach, and the summary
// with the answers.

type Choices = Omit<ClaimPage, "claim">;

/** Which Agent the Owner answers for: a new one by its name, or one of theirs. */
type Identity = { readonly handle: string } | { readonly agent_id: string };

export interface OwnerNamed {
  readonly name: string;
  readonly email: string;
}

/** The title of each part of the form. */
export const partTitle = "text-base font-medium";

/** Which Agent: a new one with its name, or one of the Owner's that registered again. */
function AgentFields({
  agents,
  handle,
  onHandle,
  attaching,
  onAttaching,
  attached,
  onAttachTo,
  placeholder,
  nameNote,
  again,
  attachedNote,
}: {
  agents: Choices["agents"]["items"];
  handle: string;
  onHandle: (handle: string) => void;
  attaching: boolean;
  onAttaching: (attaching: boolean) => void;
  attached: Choices["agents"]["items"][number] | undefined;
  onAttachTo: (id: string) => void;
  placeholder: string;
  nameNote: string;
  again: string;
  attachedNote: (handle: string) => string;
}) {
  const id = useId();
  // The link that switches goes away with the field it was under: the focus goes to the other one.
  const [switched, setSwitched] = useState(false);
  const choices = agents.map((agent) => ({ value: agent.id, label: agent.handle }));
  const link = (label: string, to: boolean) => (
    <button
      type="button"
      className={cn(
        quietLink,
        "w-fit! text-left text-sm underline decoration-muted-foreground/50 underline-offset-4",
      )}
      onClick={() => {
        setSwitched(true);
        onAttaching(to);
      }}
    >
      {label}
    </button>
  );

  if (attaching) {
    return (
      <Field>
        <FieldLabel htmlFor={`${id}-agent`} className={partTitle}>
          Which of your Agents
        </FieldLabel>
        <Select<string>
          name="agent_id"
          required
          value={attached?.id ?? null}
          onValueChange={(chosen) => onAttachTo(chosen ?? "")}
          items={choices}
        >
          <SelectTrigger
            id={`${id}-agent`}
            aria-describedby={`${id}-agent-note`}
            autoFocus={switched}
            className="w-full max-w-90"
          >
            <SelectValue placeholder="Choose an Agent" />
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
        <FieldDescription id={`${id}-agent-note`}>
          {attachedNote(attached?.handle ?? "one of them")}
        </FieldDescription>
        {link("It is a new Agent", false)}
      </Field>
    );
  }
  return (
    <Field>
      <FieldLabel htmlFor={`${id}-handle`} className={partTitle}>
        Its name
      </FieldLabel>
      <FieldDescription id={`${id}-handle-note`}>{nameNote}</FieldDescription>
      <Input
        id={`${id}-handle`}
        name="handle"
        value={handle}
        onChange={(event) => onHandle(event.currentTarget.value)}
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
        maxLength={30}
        placeholder={placeholder}
        aria-describedby={`${id}-handle-note`}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        autoFocus={switched}
        className="max-w-90"
        required
      />
      {agents.length > 0 && link(again, true)}
    </Field>
  );
}

/**
 * The form where an Owner answers for an Agent: `children` first, then which Agent it is and what it
 * may reach, nothing until they choose it. What they grant stays in view in a sentence, with the
 * answers: beside the form on a wide screen, at the bottom of a phone's.
 */
export function AgentForm({
  page,
  owner,
  accept,
  acceptLater,
  ceilingNote,
  busy,
  error,
  onAccept,
  onRefuse,
  children,
  ...fields
}: {
  page: Choices;
  owner: OwnerNamed | undefined;
  /** The button that accepts a new Agent. */
  accept: string;
  /** The same in a sentence, such as "claim it". */
  acceptLater: string;
  /** What else than revoking an Agent an Owner may do who has as many as they may. */
  ceilingNote: string;
  placeholder: string;
  nameNote: string;
  /** The link to choose one of the Owner's Agents. */
  again: string;
  attachedNote: (handle: string) => string;
  busy: boolean;
  error: string | undefined;
  onAccept: (form: FormData, answer: Identity & Scope) => void;
  onRefuse: (form: FormData) => void;
  children?: ReactNode;
}) {
  const { workspaces, projects, agents } = page;
  const [handle, setHandle] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [attachTo, setAttachTo] = useState("");
  const attached = attaching ? agents.items.find((agent) => agent.id === attachTo) : undefined;
  const controller = useScopeController(workspaces, projects);
  const full = !attaching && agents.count >= agents.limit;
  const name = attached?.handle ?? (attaching ? "" : handle.trim());

  function attach(id: string): void {
    setAttachTo(id);
    controller.reset(agents.items.find((agent) => agent.id === id)?.scope);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // The name as the field holds it, which may have been typed before this script ran.
        const form = new FormData(event.currentTarget);
        onAccept(form, {
          ...(attached === undefined
            ? { handle: String(form.get("handle") ?? "").trim() }
            : { agent_id: attached.id }),
          ...chosenScope(controller.state, workspaces, projects),
        });
      }}
      className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-11"
    >
      {/* What takes the focus is scrolled clear of the summary at the bottom of a phone. */}
      <div className="grid min-w-0 gap-8 max-lg:[&_:is(input,button)]:scroll-mb-56">
        {children}
        <AgentFields
          {...fields}
          agents={agents.items}
          handle={handle}
          onHandle={setHandle}
          attaching={attaching}
          onAttaching={(next) => {
            setAttaching(next);
            attach("");
          }}
          attached={attached}
          onAttachTo={attach}
        />
        <ScopeFields workspaces={workspaces} projects={projects} controller={controller} foldRare />
      </div>

      {/* On a screen this low, such as above a keyboard, it would cover the field typed in. */}
      <aside
        aria-label="Summary"
        className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 text-card-foreground max-lg:z-10 max-lg:border-input max-lg:shadow-lg max-lg:[@media(min-height:34rem)]:sticky max-lg:[@media(min-height:34rem)]:bottom-3 lg:sticky lg:top-6 lg:gap-4 lg:p-5"
      >
        <div className="max-lg:max-h-32 max-lg:overflow-y-auto">
          <ScopeSummary
            name={name === "" ? "This Agent" : name}
            later={attaching ? "attach it" : acceptLater}
            workspaces={workspaces}
            projects={projects}
            state={controller.state}
          />
        </div>
        {owner !== undefined && (
          <p className="text-sm wrap-anywhere text-muted-foreground max-lg:sr-only">
            You are its Owner: {owner.name || owner.email}.
          </p>
        )}
        {full && (
          <FieldError>
            You already have {agents.limit} Agents, the most one Owner may have. Revoke one you no
            longer use first, {ceilingNote}.
          </FieldError>
        )}
        {error !== undefined && <FieldError>{error}</FieldError>}
        <div className="flex gap-2">
          <BusyButton
            type="submit"
            busy={busy}
            disabled={full}
            className="h-auto min-h-8 flex-1 py-1 whitespace-normal wrap-anywhere lg:flex-none"
          >
            {attaching
              ? attached === undefined
                ? "Attach it"
                : `Attach to ${attached.handle}`
              : accept}
          </BusyButton>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={(event) => {
              const form = event.currentTarget.form;
              if (form !== null) {
                onRefuse(new FormData(form));
              }
            }}
          >
            Refuse
          </Button>
        </div>
      </aside>
    </form>
  );
}
