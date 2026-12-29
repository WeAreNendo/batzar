import { useSyncExternalStore } from "react";
import { TaskStateBadge } from "./badges.tsx";
import { LinksField } from "./links-field.tsx";
import { FormActions, PostedForm } from "./posted-form.tsx";
import { TokenPicker } from "./token-picker.tsx";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Task } from "@/auth/projects";
import type { TaskValues } from "@/auth/tasks";
import { priorities, priorityName } from "@/lib/priorities";
import { cn } from "@/lib/utils";

/** A Task that another may wait on, as the form names it. */
export type Candidate = Pick<Task, "id" | "title" | "state">;

/** Whether a Task answers to what was typed, by its title or its identifier. */
function taskAnswersTo({ id, title }: Candidate, typed: string): boolean {
  const query = typed.trim().toLowerCase();
  return title.toLowerCase().includes(query) || id.toLowerCase().startsWith(query);
}

const never = () => () => {};

/** Whether scripts run here: not on the server, nor in a browser that runs none. */
function useScripts(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}

/**
 * The Tasks a new one waits on, searched by title among `candidates` and kept as tokens. Without
 * script, a list of checkboxes sends the same fields.
 */
function WaitsOn({
  candidates,
  dependsOn,
}: {
  readonly candidates: ReadonlyArray<Candidate>;
  readonly dependsOn: ReadonlyArray<string>;
}) {
  const scripts = useScripts();
  return (
    <div className="min-w-0">
      <Field className="noscript:hidden">
        <FieldLabel htmlFor="task-waits-on">Waits on</FieldLabel>
        <TokenPicker
          id="task-waits-on"
          items={candidates}
          defaultChosen={candidates.filter(({ id }) => dependsOn.includes(id))}
          nameOf={({ title }) => title}
          answersTo={taskAnswersTo}
          nothing="No open Task has that in its title."
          unchosen="Choose a Task from the list, or empty the field."
          placeholder="Search a Task"
          // Not sent beside the checkboxes, which stand in for them without script.
          fields={(chosen) =>
            scripts &&
            chosen.map(({ id }) => <input key={id} type="hidden" name="depends_on" value={id} />)
          }
        />
      </Field>
      <noscript>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium">Waits on</legend>
          <div className="grid max-h-64 gap-2.5 overflow-y-auto p-1">
            {candidates.map((task) => (
              <label key={task.id} className="flex items-start gap-2.5 text-sm/5">
                <input
                  type="checkbox"
                  name="depends_on"
                  value={task.id}
                  defaultChecked={dependsOn.includes(task.id)}
                  className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <span className="min-w-0 wrap-anywhere">
                  {task.title} <TaskStateBadge state={task.state} />
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </noscript>
    </div>
  );
}

/**
 * The fields an Owner creates a Task with: a title, a description that becomes its first Message,
 * its priority, the Tasks of the Project it waits on, if there are some, and its Links.
 */
export function TaskFields({
  values,
  candidates,
}: {
  /** What the fields hold at first, such as what was typed before a refusal. */
  readonly values: TaskValues;
  /** The Tasks it may wait on: those of the Project not closed yet. */
  readonly candidates: ReadonlyArray<Candidate>;
}) {
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="task-title">Title</FieldLabel>
        <Input id="task-title" name="title" required maxLength={200} defaultValue={values.title} />
      </Field>
      <Field>
        <FieldLabel htmlFor="task-description">
          What done means, and what to know before starting
        </FieldLabel>
        <Textarea
          id="task-description"
          name="description"
          required
          rows={6}
          className="min-h-36"
          defaultValue={values.description}
        />
      </Field>
      <div
        className={cn("grid items-start gap-5", candidates.length > 0 && "sm:grid-cols-[9rem_1fr]")}
      >
        <Field>
          <FieldLabel htmlFor="task-priority">Priority</FieldLabel>
          <NativeSelect
            id="task-priority"
            name="priority"
            defaultValue={values.priority}
            className={cn(candidates.length === 0 && "sm:max-w-36")}
          >
            {priorities.map((priority) => (
              <NativeSelectOption key={priority} value={priority}>
                {priorityName(priority)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {candidates.length > 0 && <WaitsOn candidates={candidates} dependsOn={values.dependsOn} />}
      </div>
      <LinksField id="task-links" defaultValue={values.links} />
    </FieldGroup>
  );
}

/** Creates a Task, from the page that shows it. */
export function TaskForm({
  idempotencyKey,
  cancels,
  ...fields
}: Parameters<typeof TaskFields>[0] & {
  /** The idempotency key the form sends, the same each time it is sent. */
  readonly idempotencyKey: string;
  /** Where to go rather than create it. */
  readonly cancels: string;
}) {
  return (
    <PostedForm intent="create_task" idempotencyKey={idempotencyKey}>
      <TaskFields {...fields} />
      <FormActions submit="Create the Task" cancels={cancels} />
    </PostedForm>
  );
}
