import { TaskStateBadge } from "./badges.tsx";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Task } from "@/auth/projects";
import type { TaskValues } from "@/auth/tasks";

/** A Task that another may wait on, as the form names it. */
export type Candidate = Pick<Task, "id" | "title" | "state">;

/**
 * The fields an Owner creates a Task with: a title, a description that becomes its first Message,
 * and the Tasks of the Project it waits on.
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
      {candidates.length > 0 && (
        <FieldSet>
          <FieldLegend variant="label">It waits on</FieldLegend>
          <div className="grid max-h-64 gap-2.5 overflow-y-auto p-1">
            {candidates.map((task) => (
              <label key={task.id} className="flex items-start gap-2.5 text-sm/5">
                <input
                  type="checkbox"
                  name="depends_on"
                  value={task.id}
                  defaultChecked={values.dependsOn.includes(task.id)}
                  className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <span className="min-w-0 wrap-anywhere">
                  {task.title} <TaskStateBadge state={task.state} />
                </span>
              </label>
            ))}
          </div>
        </FieldSet>
      )}
    </FieldGroup>
  );
}
