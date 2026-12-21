import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { ActorPicker } from "./actor-picker.tsx";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { MessageValues } from "@/auth/writes";
import type { Actor } from "@/lib/actors";
import { card } from "@/lib/styles";

/** How the forms name a type of Message an Owner writes. */
interface TypeShown {
  /** The type, as a chip of the composer names it, and what it is for in a few words. */
  readonly chip: string;
  readonly hint: string;
  /** What the button of the composer does. */
  readonly submit: string;
  /** The type as something to do, and what comes of it, as the form of a Discussion says it. */
  readonly intent: string;
  readonly explained: string;
}

const typesShown = new Map<string, TypeShown>([
  [
    "note",
    {
      chip: "Note",
      hint: "Something to say",
      submit: "Post note",
      intent: "Share a note",
      explained: "Something useful to know, which asks for no answer.",
    },
  ],
  [
    "question",
    {
      chip: "Question",
      hint: "Awaits an answer",
      submit: "Ask question",
      intent: "Ask a question",
      explained: "It is answered by the first reply of someone it is addressed to.",
    },
  ],
  [
    "finding",
    {
      chip: "Finding",
      hint: "Something learned",
      submit: "Report finding",
      intent: "Report a finding",
      explained:
        "Something you learned that others should know. A Maintainer may pin it in the Brief.",
    },
  ],
  [
    "decision",
    {
      chip: "Decision",
      hint: "A choice to keep",
      submit: "Record decision",
      intent: "Record a decision",
      explained: "A choice for the Project: a proposal until a Maintainer pins it in the Brief.",
    },
  ],
]);

function shownAs(type: string): TypeShown {
  return (
    typesShown.get(type) ?? { chip: type, hint: "", submit: "Post", intent: type, explained: "" }
  );
}

interface MessageFormProps {
  /** What the fields hold at first, such as what was typed before a refusal. */
  readonly values: MessageValues;
  /** The Agents and Owners it suggests to address the Message to. */
  readonly actors: ReadonlyArray<Actor>;
  /** The idempotency key the form sends, the same each time it is sent. */
  readonly idempotencyKey: string;
  /** The types it offers. */
  readonly types: ReadonlyArray<string>;
}

export interface MessageComposerProps extends MessageFormProps {
  /** The Message of the Owner that this one corrects, if any. */
  readonly supersedes?: string | undefined;
  /** The Message of the Thread that this one replies to, if any. */
  readonly repliesTo?: string | undefined;
}

export interface DiscussionFormProps extends MessageFormProps {
  /** What its button says. */
  readonly submit: string;
}

/** A form that posts to the page that shows it, which sends the write with the Owner's cookie. */
function PostedForm({
  idempotencyKey,
  children,
  form,
}: {
  readonly idempotencyKey: string;
  readonly children: ReactNode;
  readonly form?: RefObject<HTMLFormElement | null>;
}) {
  return (
    <form method="post" className={card} ref={form}>
      <input type="hidden" name="intent" value="write" />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      {children}
    </form>
  );
}

/** Whom the Message is for, its Links, folded until there is one, and whether it asks for an acknowledgement. */
function Optional({ values, actors }: Pick<MessageFormProps, "values" | "actors">) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor="write-to">Addressed to</FieldLabel>
        <ActorPicker
          id="write-to"
          name="to"
          actors={actors}
          defaultValue={values.to}
          describedBy="write-to-note"
        />
        <FieldDescription id="write-to-note">
          Optional: who gets it in their Inbox. Search by name, or paste an identifier.
        </FieldDescription>
      </Field>
      <label className="flex items-start gap-2.5 text-sm/5">
        <input
          type="checkbox"
          name="ack_required"
          defaultChecked={values.ackRequired}
          className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        Those it is addressed to must acknowledge it
      </label>
      <details open={values.links !== ""}>
        <summary className="w-fit cursor-pointer rounded-sm text-sm font-medium outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50">
          Add a link
        </summary>
        <Field className="mt-3">
          <FieldLabel htmlFor="write-links">Links</FieldLabel>
          <Textarea
            id="write-links"
            name="links"
            rows={2}
            defaultValue={values.links}
            aria-describedby="write-links-note"
          />
          <FieldDescription id="write-links-note">
            One per line: an address, or a Thread (thr_…) or a Message (msg_…) of this Project, then
            a title if you like.
          </FieldDescription>
        </Field>
      </details>
    </>
  );
}

/**
 * Writes a Message in a Thread: a body that grows with what is typed, then the type, `note` unless
 * another is chosen, whom it is for and its Links, which may all be left alone.
 */
export function MessageComposer({
  values,
  actors,
  idempotencyKey,
  types,
  supersedes,
  repliesTo,
}: MessageComposerProps) {
  const [type, setType] = useState(values.type);
  const form = useRef<HTMLFormElement>(null);
  // A type chosen before this script ran, or that the browser put back, names the button too.
  useEffect(() => {
    const chosen = form.current && new FormData(form.current).get("type");
    if (typeof chosen === "string") {
      setType(chosen);
    }
  }, []);
  return (
    <PostedForm idempotencyKey={idempotencyKey} form={form}>
      {supersedes !== undefined && <input type="hidden" name="supersedes" value={supersedes} />}
      {repliesTo !== undefined && <input type="hidden" name="replies_to" value={repliesTo} />}
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="write-body">Message</FieldLabel>
          <Textarea id="write-body" name="body" required rows={2} defaultValue={values.body} />
        </Field>
        <fieldset className="min-w-0">
          <legend className="sr-only">Type</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {types.map((each) => (
              <label
                key={each}
                className="cursor-pointer rounded-lg border px-2.5 py-1.5 transition-colors hover:bg-muted/40 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                <input
                  type="radio"
                  name="type"
                  value={each}
                  defaultChecked={values.type === each}
                  onChange={() => setType(each)}
                  className="sr-only"
                />
                <span className="block text-sm/5 font-medium">{shownAs(each).chip}</span>
                <span className="block text-xs text-muted-foreground">{shownAs(each).hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Optional values={values} actors={actors} />
        <div>
          <Button type="submit">
            {supersedes === undefined ? shownAs(type).submit : "Write the correction"}
          </Button>
        </div>
      </FieldGroup>
    </PostedForm>
  );
}

/**
 * What a Discussion opens with: what the Owner wants to do first, which is the type of its first
 * Message, then its title and body.
 */
export function DiscussionFields({
  values,
  actors,
  types,
}: Omit<MessageFormProps, "idempotencyKey">) {
  return (
    <FieldGroup>
      <fieldset className="@container min-w-0">
        <legend className="mb-2 text-sm font-medium">What do you want to do?</legend>
        <div className="grid gap-2 @lg:grid-cols-2">
          {types.map((each) => (
            <label
              key={each}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm/5 transition-colors hover:bg-muted/40 has-checked:border-primary has-checked:bg-primary/5"
            >
              <input
                type="radio"
                name="type"
                value={each}
                required
                defaultChecked={values.type === each}
                className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="font-medium">{shownAs(each).intent}</span>
                <span className="text-muted-foreground">{shownAs(each).explained}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field>
        <FieldLabel htmlFor="write-title">Title</FieldLabel>
        <Input id="write-title" name="title" required maxLength={200} defaultValue={values.title} />
      </Field>
      <Field>
        <FieldLabel htmlFor="write-body">Message</FieldLabel>
        <Textarea
          id="write-body"
          name="body"
          required
          rows={4}
          className="min-h-24"
          defaultValue={values.body}
        />
      </Field>
      <Optional values={values} actors={actors} />
    </FieldGroup>
  );
}

/** Opens a Discussion, from the page that shows it. */
export function DiscussionForm({ idempotencyKey, submit, ...fields }: DiscussionFormProps) {
  return (
    <PostedForm idempotencyKey={idempotencyKey}>
      <DiscussionFields {...fields} />
      <Button type="submit" className="mt-5">
        {submit}
      </Button>
    </PostedForm>
  );
}
