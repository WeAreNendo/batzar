import type { ListedWorkspace } from "./workspaces.ts";
import type { WriteRefused } from "./writes.ts";

/**
 * The form that creates a Project on the website (#343): its values, the body `project_create`
 * takes, the slug suggested from the name, and the field a refusal is about.
 */

/** What the form holds: as typed, or as shown again after a refusal. */
export interface ProjectValues {
  readonly name: string;
  readonly slug: string;
  /** The Workspace that holds it; empty for the Owner's personal Workspace. */
  readonly workspaceId: string;
  readonly reviewRequired: boolean;
}

export const emptyProject: ProjectValues = {
  name: "",
  slug: "",
  workspaceId: "",
  reviewRequired: false,
};

/** The rule of a slug, as the API checks it: the pattern of the field and its words. */
export const slugPattern = "[a-z0-9]+(-[a-z0-9]+)*";
export const slugRule = "Lowercase letters, digits and inner hyphens, at most 30 characters.";
const slugShape = new RegExp(`^${slugPattern}$`);

/** The slug a name suggests: its letters and digits, lowercase, joined by hyphens. */
export function slugFrom(name: string): string {
  return name
    .normalize("NFKD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .slice(0, 30)
    .replaceAll(/^-+|-+$/g, "");
}

/** What is wrong with a slug as typed, or `undefined` when the API would take its shape. */
export function slugProblem(slug: string): string | undefined {
  if (slug === "") {
    return undefined;
  }
  if (slug.length > 30) {
    return "At most 30 characters.";
  }
  return slugShape.test(slug) ? undefined : slugRule;
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function projectValuesOf(form: FormData): ProjectValues {
  return {
    name: text(form, "name"),
    slug: text(form, "slug"),
    workspaceId: text(form, "workspace_id"),
    reviewRequired: form.get("review_required") !== null,
  };
}

/** The body `project_create` takes. */
export interface NewProjectBody {
  name: string;
  slug: string;
  review_required: boolean;
  /** Left out for the Owner's personal Workspace. */
  workspace_id?: string;
}

/** The body of `project_create` for `values`. */
export function newProject(values: ProjectValues): NewProjectBody {
  const body: NewProjectBody = {
    name: values.name,
    slug: values.slug,
    review_required: values.reviewRequired,
  };
  if (values.workspaceId !== "") {
    body.workspace_id = values.workspaceId;
  }
  return body;
}

/** The field of the form a refusal is about, if it is about one. */
export type ProjectField = "name" | "slug" | "workspace";

/**
 * The field of the form a refusal is about, if it is about one that the form draws: a refusal of
 * the Workspace is about no field where there is a single Workspace, which the form does not offer.
 */
export function fieldOf(
  refused: Pick<WriteRefused, "code" | "message">,
  workspaceShown: boolean,
): ProjectField | undefined {
  if (refused.code === "project_slug_taken" || /\bslug\b/i.test(refused.message)) {
    return "slug";
  }
  if (refused.code === "workspace_not_found") {
    return workspaceShown ? "workspace" : undefined;
  }
  return /\bname\b/i.test(refused.message) ? "name" : undefined;
}

/** The Workspaces a Project may go in, as the form offers them: the personal one first. */
export function workspaceChoices(
  workspaces: ReadonlyArray<Pick<ListedWorkspace, "id" | "name" | "personal">>,
): Array<{ id: string; name: string }> {
  return [...workspaces]
    .sort((a, b) => Number(b.personal) - Number(a.personal))
    .map(({ id, name, personal }) => ({ id, name: personal ? `${name} (personal)` : name }));
}
