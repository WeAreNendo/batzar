import type { Scope } from "../auth/claim.ts";

/** A Workspace or a Project a scope can name. */
export interface ScopedTarget {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}
export type ScopedTargets = ReadonlyArray<ScopedTarget>;

/** A Project a scope can name, with its Workspace unless an older API answered. */
export interface ScopedProject extends ScopedTarget {
  readonly workspace_id?: string | undefined;
}
export type ScopedProjects = ReadonlyArray<ScopedProject>;

export type AccessLevel = "none" | Scope["workspaces"][number]["access"];

const widths: Record<AccessLevel, number> = { none: 0, read: 1, write: 2 };

/** Whether `access` lets an Agent do more than `other`. */
export function isWider(access: AccessLevel, other: AccessLevel): boolean {
  return widths[access] > widths[other];
}

/** The name of a target, with its slug where another one listed has the same name. */
export function nameAmong(target: ScopedTarget, among: ScopedTargets): string {
  return among.some(({ id, name }) => id !== target.id && name === target.name)
    ? `${target.name} (${target.slug})`
    : target.name;
}

/** What an Agent reaches, in words: the places it writes in, and those it only reads. */
export interface Reach {
  readonly writes: ReadonlyArray<string>;
  readonly reads: ReadonlyArray<string>;
}

/**
 * What a scope gives an Agent: its Workspaces, then the Projects whose own grant adds to that of
 * their Workspace, then writing in public Projects. A Workspace or Project the page does not list,
 * such as one the Owner left, is out of the Agent's reach and is left out.
 */
export function reachOf(
  scope: Scope,
  { workspaces, projects }: { workspaces: ScopedTargets; projects: ScopedProjects },
  callProject: (project: ScopedProject) => string = ({ name }) => name,
): Reach {
  const given = new Map(scope.workspaces.map(({ id, access }) => [id, access]));
  const own = new Map(scope.projects.map(({ id, access }) => [id, access]));
  const reached = [
    ...workspaces.map((workspace) => ({
      name: nameAmong(workspace, workspaces),
      access: given.get(workspace.id) ?? "none",
    })),
    ...projects.map((project) => {
      const access = own.get(project.id) ?? "none";
      const inherited = given.get(project.workspace_id ?? "") ?? "none";
      return { name: callProject(project), access: isWider(access, inherited) ? access : "none" };
    }),
  ];
  const named = (wanted: AccessLevel) =>
    reached.flatMap(({ name, access }) => (access === wanted ? [name] : []));
  return {
    writes: [...named("write"), ...(scope.public_write ? ["public Projects"] : [])],
    reads: named("read"),
  };
}

/** Several names in a sentence. */
export const listed = new Intl.ListFormat("en", { type: "conjunction" });
