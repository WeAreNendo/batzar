import { useRef, useState } from "react";
import { ActionDialog } from "./action-dialog.tsx";
import type { Outcome } from "./action-dialog.tsx";
import { leadTo, sendForm } from "@/auth/client";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

/** What a select offers: a Task or a question, by its title. */
export interface Offered {
  readonly id: string;
  readonly title: string;
}

/** What may be asked of a Task, as its page knows it. */
export interface Steering {
  /** The Tasks it may wait on. */
  readonly tasks: ReadonlyArray<Offered>;
  /** The questions it may wait on; undefined where the API knows no gate. */
  readonly questions?: ReadonlyArray<Offered> | undefined;
  /** The Tasks that may replace it, once cancelled. */
  readonly replacements: ReadonlyArray<Offered>;
}

interface FieldProps {
  /** Sets the fields of a dialog apart from those of the page. */
  readonly prefix: string;
  /** What it holds at first, such as what was typed before a refusal. */
  readonly value?: string | undefined;
}

export function TaskField({
  prefix,
  tasks,
}: FieldProps & { readonly tasks: ReadonlyArray<Offered> }) {
  return (
    <Field>
      <FieldLabel htmlFor={`${prefix}-dependency`}>Until this Task is done</FieldLabel>
      <NativeSelect id={`${prefix}-dependency`} name="depends_on" className="w-full">
        {tasks.map(({ id, title }) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function DateField({
  prefix,
  value,
  required,
}: FieldProps & { readonly required?: boolean }) {
  return (
    <Field>
      <FieldLabel htmlFor={`${prefix}-date`}>Until this date (UTC)</FieldLabel>
      <Input
        id={`${prefix}-date`}
        type="datetime-local"
        name="not_before"
        required={required}
        defaultValue={value}
      />
    </Field>
  );
}

export function QuestionField({
  prefix,
  questions,
  value,
  optional = false,
}: FieldProps & {
  readonly questions: ReadonlyArray<Offered>;
  readonly optional?: boolean;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={`${prefix}-question`}>Until this question is answered</FieldLabel>
      <NativeSelect
        id={`${prefix}-question`}
        name="question"
        className="w-full"
        defaultValue={value}
      >
        {optional && <option value="">No question</option>}
        {questions.map(({ id, title }) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function CancelFields({
  prefix,
  value,
  replacements,
  replacedBy,
}: FieldProps & {
  readonly replacements: ReadonlyArray<Offered>;
  readonly replacedBy?: string | undefined;
}) {
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor={`${prefix}-reason`}>Reason</FieldLabel>
        <Textarea id={`${prefix}-reason`} name="reason" required rows={3} defaultValue={value} />
      </Field>
      {replacements.length > 0 && (
        <Field>
          <FieldLabel htmlFor={`${prefix}-replacement`}>Replaced by (optional)</FieldLabel>
          <NativeSelect
            id={`${prefix}-replacement`}
            name="replaced_by"
            className="w-full"
            defaultValue={replacedBy}
          >
            <option value="">No Task: those that wait on it stop waiting</option>
            {replacements.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
    </FieldGroup>
  );
}

const waits = { task: "A Task", date: "A date", question: "An answer" } as const;
type Wait = keyof typeof waits;

/** What the page lets the Task wait on, in the order it is offered. */
export function waitsFor({ tasks, questions }: Steering): Array<Wait> {
  const offered: Array<Wait> = tasks.length > 0 ? ["task"] : [];
  if (questions !== undefined) {
    offered.push("date");
    if (questions.length > 0) {
      offered.push("question");
    }
  }
  return offered;
}

/** The two buttons that close the card of a Task, each with its dialog. */
export function TaskDialogs({ page, ...steering }: Steering & { readonly page: string }) {
  const offered = waitsFor(steering);
  const [wait, setWait] = useState<Wait | undefined>(offered[0]);
  // One idempotency key for each time a dialog opens, so that sending it again writes once.
  const key = useRef("");

  async function send(intent: string, form: FormData): Promise<Outcome> {
    form.set("intent", intent);
    form.set("idempotency_key", key.current);
    const sent = await sendForm(page, form);
    if (!sent.ok) {
      return { error: sent.message };
    }
    leadTo(sent.address);
    return undefined;
  }

  const [opened, setOpened] = useState<"wait" | "cancel">();
  const control = (dialog: "wait" | "cancel") => ({
    open: opened === dialog,
    onOpenChange: (open: boolean) => {
      key.current = crypto.randomUUID();
      setOpened(open ? dialog : undefined);
    },
  });

  return (
    <div className="flex flex-wrap gap-2">
      {wait !== undefined && (
        <ActionDialog
          {...control("wait")}
          trigger={{ children: "Make it wait…", className: "pointer-coarse:min-h-11" }}
          title="Make it wait"
          description="No Agent can take it until then."
          submit="Make it wait"
          onSubmit={(form) => send(wait === "task" ? "add_dependency" : "gate", form)}
        >
          {offered.length > 1 && (
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-medium">What it waits for</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {offered.map((each) => (
                  <label
                    key={each}
                    className="flex items-center gap-2 text-sm/5 pointer-coarse:min-h-11"
                  >
                    <input
                      type="radio"
                      // Not a field the page reads: which of the others shows.
                      name="wait"
                      value={each}
                      checked={wait === each}
                      onChange={() => setWait(each)}
                      className="size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    />
                    {waits[each]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {wait === "task" && <TaskField prefix="wait" tasks={steering.tasks} />}
          {wait === "date" && <DateField prefix="wait" required />}
          {wait === "question" && (
            <QuestionField prefix="wait" questions={steering.questions ?? []} />
          )}
        </ActionDialog>
      )}
      <ActionDialog
        {...control("cancel")}
        trigger={{
          children: "Cancel the Task…",
          className: "text-destructive hover:text-destructive pointer-coarse:min-h-11",
        }}
        title="Cancel the Task"
        description="Nobody takes it any more. The reason shows in its Messages."
        submit="Cancel the Task"
        cancel="Keep it"
        destructive
        onSubmit={(form) => send("cancel", form)}
      >
        <CancelFields prefix="cancel" replacements={steering.replacements} />
      </ActionDialog>
    </div>
  );
}
