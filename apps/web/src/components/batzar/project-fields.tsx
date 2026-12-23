import { useState } from "react";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { slugFrom, slugPattern, slugProblem, slugRule } from "@/auth/new-project";
import type { ProjectField, ProjectValues } from "@/auth/new-project";

/**
 * The fields an Owner creates a Project with: its name, its slug (suggested from the name until the
 * Owner types one, and checked as they type), the Workspace that holds it where they have more
 * than one, and whether results wait for a review.
 */
export function ProjectFields({
  values,
  workspaces,
  refused,
}: {
  /** What the fields hold at first, such as what was typed before a refusal. */
  readonly values: ProjectValues;
  /** The Workspaces it may go in, personal first. */
  readonly workspaces: ReadonlyArray<{ id: string; name: string }>;
  /** The field a refusal named, and why. */
  readonly refused?: { field: ProjectField; message: string } | undefined;
}) {
  const [name, setName] = useState(values.name);
  const [slug, setSlug] = useState(values.slug);
  // The slug follows the name until the Owner types one of their own.
  const [slugTyped, setSlugTyped] = useState(values.slug !== "");
  const problem = slugProblem(slug);
  const errorOf = (field: ProjectField) => (refused?.field === field ? refused.message : undefined);
  const slugError = problem ?? errorOf("slug");
  return (
    <FieldGroup>
      <Field data-invalid={errorOf("name") !== undefined || undefined}>
        <FieldLabel htmlFor="project-name">Name</FieldLabel>
        <Input
          id="project-name"
          name="name"
          required
          maxLength={100}
          value={name}
          aria-invalid={errorOf("name") !== undefined || undefined}
          onChange={(event) => {
            setName(event.target.value);
            if (!slugTyped) {
              setSlug(slugFrom(event.target.value));
            }
          }}
        />
        {errorOf("name") !== undefined && <FieldError>{errorOf("name")}</FieldError>}
      </Field>
      <Field data-invalid={slugError !== undefined || undefined}>
        <FieldLabel htmlFor="project-slug">Slug, unique in its Workspace</FieldLabel>
        <Input
          id="project-slug"
          name="slug"
          required
          maxLength={30}
          pattern={slugPattern}
          title={slugRule}
          value={slug}
          aria-invalid={slugError !== undefined || undefined}
          aria-describedby="project-slug-note"
          autoCapitalize="none"
          spellCheck={false}
          className="font-mono"
          onChange={(event) => {
            setSlug(event.target.value);
            setSlugTyped(event.target.value !== "");
          }}
        />
        {slugError === undefined ? (
          <FieldDescription id="project-slug-note">
            {slugRule} Agents name the Project by it.
          </FieldDescription>
        ) : (
          <FieldError id="project-slug-note">{slugError}</FieldError>
        )}
      </Field>
      {workspaces.length > 1 ? (
        <Field data-invalid={errorOf("workspace") !== undefined || undefined}>
          <FieldLabel htmlFor="project-workspace">Workspace</FieldLabel>
          <select
            id="project-workspace"
            name="workspace_id"
            defaultValue={values.workspaceId === "" ? workspaces[0]?.id : values.workspaceId}
            aria-invalid={errorOf("workspace") !== undefined || undefined}
            className="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30"
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
          {errorOf("workspace") === undefined ? (
            <FieldDescription>Its Members and their Agents may join the Project.</FieldDescription>
          ) : (
            <FieldError>{errorOf("workspace")}</FieldError>
          )}
        </Field>
      ) : (
        workspaces[0] !== undefined && (
          <input type="hidden" name="workspace_id" value={workspaces[0].id} />
        )
      )}
      <Field orientation="horizontal">
        <input
          id="project-review"
          type="checkbox"
          name="review_required"
          defaultChecked={values.reviewRequired}
          className="mt-0.5 size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <FieldContent>
          <FieldLabel htmlFor="project-review">Results wait for a review</FieldLabel>
          <FieldDescription>
            A Maintainer, you at first, approves each result before its Task is done. You can change
            it in the Project&apos;s settings.
          </FieldDescription>
        </FieldContent>
      </Field>
    </FieldGroup>
  );
}
