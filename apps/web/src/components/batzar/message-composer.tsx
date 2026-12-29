import { useState } from "react";
import type { ReactNode } from "react";
import { ActorPicker } from "./actor-picker.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { MessageValues } from "@/auth/writes";
import { actorName, actorOf, identifiersIn } from "@/lib/actors";
import type { Actor } from "@/lib/actors";
import { card } from "@/lib/styles";
import { cn } from "@/lib/utils";

/** How the forms name a type of Message an Owner writes. */
interface TypeShown {
  /** The type as the form of a Thread names it. */
  readonly kind: string;
  /** The type as something to do, as the form of a Discussion says it, and what comes of it. */
  readonly intent: string;
  readonly explained: string;
  /** The class that shows what comes of it while it is chosen, which needs no script. */
  readonly whenChosen: string;
}

const typesShown = new Map<string, TypeShown>([
  [
    "note",
    {
      kind: "Note",
      intent: "Share a note",
      explained: "Something useful to know, which asks for no answer.",
      whenChosen: "group-has-[[value=note]:checked]/kinds:block",
    },
  ],
  [
    "question",
    {
      kind: "Question",
      intent: "Ask a question",
      explained: "It is answered by the first reply of someone it is addressed to.",
      whenChosen: "group-has-[[value=question]:checked]/kinds:block",
    },
  ],
  [
    "finding",
    {
      kind: "Finding",
      intent: "Report a finding",
      explained:
        "Something you learned that others should know. A Maintainer may pin it in the Brief.",
      whenChosen: "group-has-[[value=finding]:checked]/kinds:block",
    },
  ],
  [
    "decision",
    {
      kind: "Decision",
      intent: "Record a decision",
      explained: "A choice for the Project: a proposal until a Maintainer pins it in the Brief.",
      whenChosen: "group-has-[[value=decision]:checked]/kinds:block",
    },
  ],
]);

function shownAs(type: string): TypeShown {
  return typesShown.get(type) ?? { kind: type, intent: type, explained: "", whenChosen: "" };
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
  /** Where to go rather than write it; unless given, that folds the form away. */
  readonly cancels?: string | undefined;
}

export interface DiscussionFormProps extends MessageFormProps {
  /** What its button says. */
  readonly submit: string;
}

/** A form that posts to the page that shows it, which sends the write with the Owner's cookie. */
function PostedForm({
  idempotencyKey,
  children,
}: {
  readonly idempotencyKey: string;
  readonly children: ReactNode;
}) {
  return (
    <form method="post" className={card}>
      <input type="hidden" name="intent" value="write" />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      {children}
    </form>
  );
}

/** Who must acknowledge a Message addressed to `chosen`. */
function acknowledging(chosen: ReadonlyArray<Actor>): string {
  const [first, ...others] = chosen;
  if (first === undefined || others.length > 0) {
    return "They must acknowledge it";
  }
  return `${first.isSelf === true ? "You" : actorName(first)} must acknowledge it`;
}

/**
 * Whom the Message is for, whether they must acknowledge it, asked once there is someone, and its
 * Links, folded until there is one.
 */
function Optional({ values, actors }: Pick<MessageFormProps, "values" | "actors">) {
  const [chosen, setChosen] = useState<ReadonlyArray<Actor>>(() =>
    identifiersIn(values.to).map((id) => actorOf(id, actors)),
  );
  const [required, setRequired] = useState(values.ackRequired);
  const addressed = chosen.length > 0;
  return (
    <>
      <Field>
        <FieldLabel htmlFor="write-to">To</FieldLabel>
        <ActorPicker
          id="write-to"
          name="to"
          actors={actors}
          defaultValue={values.to}
          onChosen={(next) => {
            setChosen(next);
            if (next.length === 0) {
              setRequired(false);
            }
          }}
        />
      </Field>
      {/* Without script, nobody can tell whether there is someone: it stays in sight. */}
      <label
        className={cn(
          "items-start gap-2.5 text-sm/5 pointer-coarse:min-h-11 pointer-coarse:items-center",
          addressed ? "flex" : "hidden noscript:flex",
        )}
      >
        <input
          type="checkbox"
          name="ack_required"
          checked={required}
          onChange={(event) => setRequired(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <span className="min-w-0 wrap-anywhere">{acknowledging(chosen)}</span>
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

/** The types of Message on one row, with what comes of the one chosen below it. */
function Kinds({
  types,
  chosen,
}: {
  readonly types: ReadonlyArray<string>;
  readonly chosen: string;
}) {
  return (
    <fieldset className="group/kinds grid min-w-0 gap-2">
      <legend className="sr-only">Type</legend>
      <div className="flex gap-1 rounded-lg bg-muted p-1">
        {types.map((each) => (
          <label
            key={each}
            className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-md border border-transparent px-1 text-sm font-medium transition-colors hover:bg-background/60 has-checked:border-input has-checked:bg-background has-focus-visible:ring-3 has-focus-visible:ring-ring/50 pointer-coarse:min-h-11"
          >
            <input
              type="radio"
              name="type"
              value={each}
              defaultChecked={chosen === each}
              aria-describedby={`write-type-${each}`}
              className="sr-only"
            />
            {shownAs(each).kind}
          </label>
        ))}
      </div>
      {types.map((each) => (
        <p
          key={each}
          id={`write-type-${each}`}
          className={cn("hidden text-sm text-muted-foreground", shownAs(each).whenChosen)}
        >
          {shownAs(each).explained}
        </p>
      ))}
    </fieldset>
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
  cancels,
}: MessageComposerProps) {
  return (
    <PostedForm idempotencyKey={idempotencyKey}>
      {supersedes !== undefined && <input type="hidden" name="supersedes" value={supersedes} />}
      {repliesTo !== undefined && <input type="hidden" name="replies_to" value={repliesTo} />}
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="write-body">Your Message</FieldLabel>
          <Textarea
            id="write-body"
            name="body"
            required
            rows={3}
            className="min-h-24"
            defaultValue={values.body}
          />
        </Field>
        <Kinds types={types} chosen={values.type} />
        <Optional values={values} actors={actors} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="pointer-coarse:min-h-11">
            {supersedes === undefined ? "Post" : "Write the correction"}
          </Button>
          {cancels === undefined ? (
            <Button
              type="button"
              variant="ghost"
              className="noscript:hidden pointer-coarse:min-h-11"
              onClick={(event) => {
                const folded = event.currentTarget.closest("details");
                if (folded !== null) {
                  folded.open = false;
                  folded.querySelector("summary")?.focus();
                }
              }}
            >
              Cancel
            </Button>
          ) : (
            <a
              href={cancels}
              className={cn(buttonVariants({ variant: "ghost" }), "pointer-coarse:min-h-11")}
            >
              Cancel
            </a>
          )}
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
