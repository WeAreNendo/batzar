import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { sendForm } from "../../auth/client.ts";
import { reviewChoices } from "../../auth/settings.ts";
import type { ReviewChoice } from "../../auth/settings.ts";
import type { Project } from "../../auth/projects.ts";
import { ActorPicker } from "./actor-picker.tsx";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import type { Actor } from "@/lib/actors";

type Policy = Project["review"];
type Group = keyof Policy;

export interface ReviewPolicyProps {
  /** The page that holds the form, which saves it. */
  readonly path: string;
  readonly idempotencyKey: string;
  /** The policy in force. */
  readonly inForce: Policy;
  /** The one shown at first: the policy in force, or without script the one refused. */
  readonly shown: Policy;
  /** The Agents and Owners that the picker suggests. */
  readonly actors: ReadonlyArray<Actor>;
}

interface Status {
  readonly state: "saving" | "saved" | "refused";
  /** Why the change was refused. */
  readonly reason?: string;
}

const groups = ["reviewers", "designated", "independence", "after_approval"] as const;
const arrows = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/** How long the arrow keys rest on a choice before it is saved, in milliseconds. */
export const restBeforeSaving = 600;

const same = (one: Policy[Group], other: Policy[Group]) => String(one) === String(other);
const changedBetween = (one: Policy, other: Policy) =>
  groups.filter((group) => !same(one[group], other[group]));
/** Whether a policy leaves the review to designated reviewers without naming any. */
const namesNobody = (policy: Policy) =>
  policy.reviewers === "designated" && policy.designated.length === 0;

/** A policy as the API keeps it: it forgets those named unless they are the ones who review. */
const asKept = (policy: Policy): Policy =>
  policy.reviewers === "designated" ? policy : { ...policy, designated: [] };

function formOf(policy: Policy): FormData {
  const form = new FormData();
  form.set("form", "review");
  form.set("idempotency_key", crypto.randomUUID());
  form.set("reviewers", policy.reviewers);
  form.set("designated", policy.designated.join(" "));
  form.set("independence", policy.independence);
  form.set("after_approval", policy.after_approval);
  return form;
}

/** Beside the title of a group, what became of its last change; a screen reader hears it. */
function SavedSign({ status }: { readonly status: Status | undefined }) {
  return (
    <span role="status" className="text-sm font-normal text-muted-foreground">
      {status?.state === "saving" && "Saving…"}
      {status?.state === "saved" && "Saved"}
    </span>
  );
}

function RefusedReason({ status }: { readonly status: Status | undefined }) {
  return (
    status?.state === "refused" && (
      <p role="alert" className="text-sm text-destructive">
        Not saved. {status.reason}
      </p>
    )
  );
}

interface ChoicesProps {
  readonly name: Exclude<Group, "designated">;
  readonly title: string;
  readonly choices: ReadonlyArray<ReviewChoice>;
  readonly chosen: string;
  readonly status: Status | undefined;
  readonly onPick: (value: string, withArrows: boolean) => void;
  /** Told when the focus leaves the group. */
  readonly onLeave: () => void;
}

/** A group of radio buttons as cards, each with what it means in plain words. */
function Choices({
  name,
  title,
  choices,
  chosen,
  status,
  onPick,
  onLeave,
}: ChoicesProps): ReactNode {
  const titleId = useId();
  const withArrows = useRef(false);
  return (
    <div
      role="radiogroup"
      aria-labelledby={titleId}
      className="grid gap-2"
      onKeyDown={(event: KeyboardEvent) => {
        withArrows.current = arrows.has(event.key);
      }}
      onPointerDown={() => {
        withArrows.current = false;
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          onLeave();
        }
      }}
    >
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span id={titleId} className="text-sm font-medium">
          {title}
        </span>
        <SavedSign status={status} />
      </div>
      <RefusedReason status={status} />
      {choices.map(({ value, title: called, description }) => (
        <label
          key={value}
          className="flex items-start gap-2.5 rounded-lg border p-3 text-sm/5 transition-colors hover:bg-muted/40 has-checked:border-primary has-checked:bg-primary/5"
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={chosen === value}
            onChange={() => onPick(value, withArrows.current)}
            className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <span className="grid min-w-0 gap-0.5">
            <span className="font-medium">{called}</span>
            <span className="text-muted-foreground">{description}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * The review policy of a Project, for a Maintainer: each change is saved as it is made (issue #428),
 * the whole policy at a time and one after the other, so that the last one made is the one in force.
 * Without script, the same form posts to its page with a button.
 */
export function ReviewPolicy({ path, idempotencyKey, inForce, shown, actors }: ReviewPolicyProps) {
  const [picked, setPicked] = useState(shown);
  const [statuses, setStatuses] = useState<Partial<Record<Group, Status>>>({});
  const form = useRef<HTMLFormElement>(null);
  // What the queue reads between two answers, ahead of what the screen last drew.
  const wanted = useRef(shown);
  const saved = useRef(inForce);
  const saving = useRef(false);
  // The groups changed since the last save, the latest last: those that say what became of it.
  const touched = useRef(new Set<Group>());
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);

  const want = (policy: Policy) => {
    wanted.current = policy;
    setPicked(policy);
  };
  const say = (named: ReadonlyArray<Group>, status: Status | undefined) => {
    setStatuses((before) => ({
      ...before,
      ...Object.fromEntries(named.map((group) => [group, status])),
    }));
  };

  /** What can be saved of the policy wanted: who reviews stays as it was until someone is named. */
  const savable = (): Policy => {
    const { reviewers, designated } = saved.current;
    return asKept(
      namesNobody(wanted.current) ? { ...wanted.current, reviewers, designated } : wanted.current,
    );
  };

  const save = async () => {
    clearTimeout(rest.current);
    rest.current = undefined;
    if (saving.current) {
      return;
    }
    saving.current = true;
    let sent = savable();
    let changed = changedBetween(sent, saved.current);
    while (changed.length > 0) {
      const said = [...touched.current].filter((group) => changed.includes(group));
      for (const group of said) {
        touched.current.delete(group);
      }
      say(said, { state: "saving" });
      const answer = await sendForm(path, formOf(sent));
      // What changed again meanwhile is not settled by this answer.
      const again = changedBetween(asKept(wanted.current), sent);
      if (answer.ok) {
        saved.current = sent;
        say(said, undefined);
        say(
          said.filter((group) => !again.includes(group)),
          { state: "saved" },
        );
      } else {
        const back = { ...wanted.current };
        if (!again.includes("reviewers") && !again.includes("designated")) {
          back.reviewers = saved.current.reviewers;
          back.designated = saved.current.designated;
        }
        for (const group of ["independence", "after_approval"] as const) {
          if (!again.includes(group)) {
            back[group] = saved.current[group];
          }
        }
        want(back);
        say(said, undefined);
        say(said.slice(-1), { state: "refused", reason: answer.message });
      }
      if (rest.current !== undefined) {
        // The arrow keys are crossing a group: it is saved once they rest.
        break;
      }
      sent = savable();
      changed = changedBetween(sent, saved.current);
    }
    saving.current = false;
  };

  const change = (part: Partial<Policy>, withArrows = false) => {
    want({ ...wanted.current, ...part });
    const changing = groups.filter((group) => group in part);
    for (const group of changing) {
      touched.current.delete(group);
      touched.current.add(group);
    }
    say(changing, undefined);
    clearTimeout(rest.current);
    rest.current = undefined;
    if (withArrows) {
      rest.current = setTimeout(() => void save(), restBeforeSaving);
    } else {
      void save();
    }
  };
  const saveNow = () => {
    if (rest.current !== undefined) {
      void save();
    }
  };

  // A choice picked before this script ran is already on the screen: it is saved too.
  useEffect(() => {
    const early: Partial<Policy> = {};
    const fields = new FormData(form.current ?? undefined);
    for (const group of ["reviewers", "independence", "after_approval"] as const) {
      const value = fields.get(group);
      if (typeof value === "string" && value !== shown[group]) {
        early[group] = value;
      }
    }
    if (Object.keys(early).length > 0) {
      change(early);
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- Once, as the script starts.
  }, []);

  const group = (name: Exclude<Group, "designated">, title: string) => (
    <Choices
      name={name}
      title={title}
      choices={reviewChoices[name]}
      chosen={picked[name]}
      status={statuses[name]}
      onPick={(value, withArrows) => change({ [name]: value }, withArrows)}
      onLeave={saveNow}
    />
  );

  return (
    <form
      ref={form}
      method="post"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <input type="hidden" name="form" value="review" />
      <FieldGroup>
        {group("reviewers", "Who reviews")}
        <Field>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <FieldLabel htmlFor="review-designated">Designated reviewers</FieldLabel>
            <SavedSign status={statuses.designated} />
          </div>
          <RefusedReason status={statuses.designated} />
          <ActorPicker
            id="review-designated"
            name="designated"
            actors={actors}
            value={picked.designated}
            describedBy="review-designated-note"
            onChosen={(chosen) => change({ designated: chosen.map(({ id }) => id) })}
          />
          <p role="status" className="text-sm font-medium empty:hidden">
            {namesNobody(picked) &&
              "Name at least one reviewer. Until then, the former policy applies."}
            {picked.reviewers !== "designated" &&
              picked.designated.length > 0 &&
              "Not saved until you choose “Designated reviewers” above."}
          </p>
          <FieldDescription id="review-designated-note">
            Who reviews when you choose “Designated reviewers”, at most 20. Search by name, or paste
            an identifier.
          </FieldDescription>
        </Field>
        {group("independence", "How independent a reviewer must be")}
        {group("after_approval", "What an approval does")}
        <noscript>
          <Button type="submit">Save the review policy</Button>
        </noscript>
      </FieldGroup>
    </form>
  );
}
