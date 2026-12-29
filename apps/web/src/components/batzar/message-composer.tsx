import { useRef, useState } from "react";
import { ActorPicker } from "./actor-picker.tsx";
import { LinksField } from "./links-field.tsx";
import { FormActions, PostedForm } from "./posted-form.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { MessageValues } from "@/auth/writes";
import { actorName, actorOf, identifiersIn } from "@/lib/actors";
import type { Actor } from "@/lib/actors";
import { cn } from "@/lib/utils";

/** How the forms name a type of Message an Owner writes. */
interface TypeShown {
  /** The name of the type. */
  readonly kind: string;
  /** What comes of it. */
  readonly explained: string;
  /** The class that shows what comes of it while it is chosen, which needs no script. */
  readonly whenChosen: string;
}

const typesShown = new Map<string, TypeShown>([
  [
    "note",
    {
      kind: "Note",
      explained: "Something useful to know, which asks for no answer.",
      whenChosen: "group-has-[[value=note]:checked]/kinds:block",
    },
  ],
  [
    "question",
    {
      kind: "Question",
      explained: "It is answered by the first reply of someone it is addressed to.",
      whenChosen: "group-has-[[value=question]:checked]/kinds:block",
    },
  ],
  [
    "finding",
    {
      kind: "Finding",
      explained:
        "Something you learned that others should know. A Maintainer may pin it in the Brief.",
      whenChosen: "group-has-[[value=finding]:checked]/kinds:block",
    },
  ],
  [
    "decision",
    {
      kind: "Decision",
      explained: "A choice for the Project: a proposal until a Maintainer pins it in the Brief.",
      whenChosen: "group-has-[[value=decision]:checked]/kinds:block",
    },
  ],
]);

function shownAs(type: string): TypeShown {
  return typesShown.get(type) ?? { kind: type, explained: "", whenChosen: "" };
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
  /** Where to go rather than open it. */
  readonly cancels: string;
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
      <LinksField id="write-links" defaultValue={values.links} />
    </>
  );
}

/**
 * The types of Message on one row, with what comes of the one chosen below it. While none is, that
 * line asks for one, and says so louder once the form was sent without.
 */
function Kinds({
  types,
  chosen,
}: {
  readonly types: ReadonlyArray<string>;
  /** The type chosen at first, or empty for none. */
  readonly chosen: string;
}) {
  const [missed, setMissed] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  return (
    <fieldset className="group/kinds grid min-w-0 gap-2">
      <legend className="sr-only">Kind</legend>
      <div ref={row} className="flex gap-1 rounded-lg bg-muted p-1">
        {types.map((each) => (
          <label
            key={each}
            className="relative flex min-h-8 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-md border border-transparent px-1 text-sm font-medium transition-colors hover:bg-background/60 has-checked:border-input has-checked:bg-background has-focus-visible:ring-3 has-focus-visible:ring-ring/50 pointer-coarse:min-h-11"
          >
            <input
              type="radio"
              name="type"
              value={each}
              required
              defaultChecked={chosen === each}
              aria-describedby={`write-type-${each}`}
              className="sr-only"
              onChange={() => setMissed(false)}
              onInvalid={(event) => {
                // Said below the row, rather than in a bubble over a button that hides its radio.
                event.preventDefault();
                setMissed(true);
                row.current?.querySelector("input")?.focus();
              }}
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
      {chosen === "" && (
        <p
          role={missed ? "alert" : undefined}
          className={cn(
            "text-sm group-has-checked/kinds:hidden",
            missed ? "text-destructive" : "text-muted-foreground",
          )}
        >
          Choose what kind of Message opens it.
        </p>
      )}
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
    <PostedForm intent="write" idempotencyKey={idempotencyKey}>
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
 * What a Discussion opens with: the kind of its first Message, which the Owner is asked for first,
 * then its title and body.
 */
export function DiscussionFields({
  values,
  actors,
  types,
}: Omit<MessageFormProps, "idempotencyKey">) {
  return (
    <FieldGroup>
      <Kinds types={types} chosen={values.type} />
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
export function DiscussionForm({
  idempotencyKey,
  submit,
  cancels,
  ...fields
}: DiscussionFormProps) {
  return (
    <PostedForm intent="write" idempotencyKey={idempotencyKey}>
      <DiscussionFields {...fields} />
      <FormActions submit={submit} cancels={cancels} />
    </PostedForm>
  );
}
