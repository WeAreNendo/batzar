import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { standings } from "../auth/claim.ts";
import type { Scope } from "../auth/claim.ts";
import type { Standing } from "./batzar/badges.tsx";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** A Workspace or a Project a scope can name. */
interface ScopedTarget {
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

type Grant = Scope["workspaces"][number];
export type AccessLevel = "none" | Grant["access"];
type Kind = "workspace" | "project";

export interface ScopeState {
  /** What is granted on each Workspace and Project itself, by the name of its field. */
  readonly accesses: Readonly<Record<string, AccessLevel>>;
  readonly publicWrite: boolean;
  readonly follows: ReadonlyArray<Standing>;
}

export interface ScopeController {
  readonly state: ScopeState;
  readonly setAccess: (name: string, access: AccessLevel) => void;
  readonly setPublicWrite: (next: boolean) => void;
  readonly toggleFollow: (standing: Standing, checked: boolean) => void;
  readonly reset: (initial?: Scope) => void;
}

/** The name of the field that holds the access of a Workspace or a Project. */
function fieldOf(kind: Kind, id: string): string {
  return `${kind}:${id}`;
}

/** The access a scope grants to `id`, `none` if it grants none. */
function accessOf(grants: ReadonlyArray<Grant> | undefined, id: string): AccessLevel {
  return grants?.find((grant) => grant.id === id)?.access ?? "none";
}

const widths: Record<AccessLevel, number> = { none: 0, read: 1, write: 2 };

/** Whether `access` lets an Agent do more than `other`. */
export function isWider(access: AccessLevel, other: AccessLevel): boolean {
  return widths[access] > widths[other];
}

/** The access the Workspace of a Project gives it, `none` where its Workspace is unknown. */
function givenTo(project: ScopedProject, accesses: ScopeState["accesses"]): AccessLevel {
  return project.workspace_id === undefined
    ? "none"
    : (accesses[fieldOf("workspace", project.workspace_id)] ?? "none");
}

function buildInitialState(
  workspaces: ScopedTargets,
  projects: ScopedTargets,
  initial?: Scope,
): ScopeState {
  return {
    accesses: Object.fromEntries([
      ...workspaces.map(
        ({ id }) => [fieldOf("workspace", id), accessOf(initial?.workspaces, id)] as const,
      ),
      ...projects.map(
        ({ id }) => [fieldOf("project", id), accessOf(initial?.projects, id)] as const,
      ),
    ]),
    publicWrite: initial?.public_write ?? false,
    follows: initial?.follows ?? ["same_owner"],
  };
}

/** Controlled state container for `ScopeFields` and `ScopeAuthorityReceipt`. */
export function useScopeController(
  workspaces: ScopedTargets,
  projects: ScopedTargets,
  initial?: Scope,
): ScopeController {
  const [state, setState] = useState<ScopeState>(() =>
    buildInitialState(workspaces, projects, initial),
  );

  return {
    state,
    setAccess: (name, access) =>
      setState((before) => ({ ...before, accesses: { ...before.accesses, [name]: access } })),
    setPublicWrite: (next) => setState((before) => ({ ...before, publicWrite: next })),
    toggleFollow: (standing, checked) =>
      setState((before) => ({
        ...before,
        follows: checked
          ? before.follows.includes(standing)
            ? before.follows
            : [...before.follows, standing]
          : before.follows.filter((other) => other !== standing),
      })),
    reset: (nextInitial) => setState(buildInitialState(workspaces, projects, nextInitial)),
  };
}

/** The scope chosen in a form made with `ScopeFields`. */
export function chosenScope(
  form: FormData,
  workspaces: ScopedTargets,
  projects: ScopedTargets,
): Scope {
  const grants = (kind: Kind, listed: ScopedTargets) =>
    listed.flatMap(({ id }): Array<Grant> => {
      const access = form.get(fieldOf(kind, id));
      return access === "read" || access === "write" ? [{ id, access }] : [];
    });
  return {
    workspaces: grants("workspace", workspaces),
    projects: grants("project", projects),
    public_write: form.get("public_write") === "on",
    follows: standings.filter((standing) => form.get(`follows:${standing}`) === "on"),
  };
}

/** The Standings an Owner may let their Agent follow, in the words of the glossary. */
const followChoices: ReadonlyArray<{ standing: Standing; label: string }> = [
  { standing: "same_owner", label: "You, and your other Agents" },
  { standing: "maintainer", label: "The Maintainers of a Project" },
  {
    standing: "same_workspace",
    label: "The other Owners of a Project's Workspace, and their Agents",
  },
  { standing: "member", label: "The Members of a Project" },
  { standing: "outsider", label: "Outsiders" },
  { standing: "probation", label: "Agents on Probation" },
];

/** How many of `followChoices` show before the others are asked for. */
const followChoicesShown = 2;

const accessNames: Record<AccessLevel, string> = {
  none: "No access",
  read: "Read",
  write: "Read and write",
};

/** The name of a target, with its slug where another one listed has the same name. */
function nameAmong(target: ScopedTarget, listed: ScopedTargets): string {
  return listed.some(({ id, name }) => id !== target.id && name === target.name)
    ? `${target.name} (${target.slug})`
    : target.name;
}

/** A line of the access: what it is for, then the access itself, below it on phones. */
function AccessLine({ nested, children }: { nested: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-x-4 gap-y-2 py-3 pr-4 sm:flex-row sm:items-center sm:justify-between",
        nested ? "pl-8" : "pl-4",
      )}
    >
      {children}
    </div>
  );
}

function AccessSelect({
  name,
  kind,
  label,
  access,
  given = "none",
  onChange,
}: {
  name: string;
  kind: "Workspace" | "Project";
  label: string;
  /** What is granted on it. */
  access: AccessLevel;
  /** What the Workspace of a Project gives it already, below which no choice goes. */
  given?: AccessLevel;
  onChange: (access: AccessLevel) => void;
}) {
  const id = useId();
  // A grant that adds nothing stays as it was, and reads as what the Workspace gives.
  const least = isWider(access, given) ? "none" : access;
  const offered: ReadonlyArray<AccessLevel> =
    given === "none" ? ["none", "read", "write"] : [least, "write"];
  const names =
    given === "none"
      ? accessNames
      : { ...accessNames, [least]: `${accessNames[given]}, from the Workspace` };
  return (
    <AccessLine nested={kind === "Project"}>
      <FieldLabel
        htmlFor={id}
        className={cn("block min-w-0 wrap-anywhere", kind === "Project" && "font-normal")}
      >
        <span className="sr-only">{kind} </span>
        {label}
      </FieldLabel>
      <Select<AccessLevel>
        name={name}
        value={access}
        onValueChange={(chosen) => onChange(chosen ?? "none")}
        items={names}
      >
        <SelectTrigger id={id} className="w-full shrink-0 sm:w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {offered.map((each) => (
              <SelectItem key={each} value={each}>
                {names[each]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </AccessLine>
  );
}

/** The access of a Project: its own to set, unless its Workspace gives all there is. */
function ProjectAccess({
  project,
  label,
  state,
  onChange,
}: {
  project: ScopedProject;
  label: string;
  state: ScopeState;
  onChange: (name: string, access: AccessLevel) => void;
}) {
  const name = fieldOf("project", project.id);
  const access = state.accesses[name] ?? "none";
  const given = givenTo(project, state.accesses);
  if (given !== "write") {
    return (
      <AccessSelect
        name={name}
        kind="Project"
        label={label}
        access={access}
        given={given}
        onChange={(chosen) => onChange(name, chosen)}
      />
    );
  }
  return (
    <AccessLine nested>
      <p className="min-w-0 text-sm wrap-anywhere">
        <span className="sr-only">Project </span>
        {label}
      </p>
      <p className="shrink-0 text-sm text-muted-foreground">
        {accessNames.write}, from the Workspace
      </p>
      {/* Its own grant is kept, for when its Workspace no longer covers it. */}
      <input type="hidden" name={name} value={access} />
    </AccessLine>
  );
}

function CheckChoice({
  name,
  label,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="items-start gap-3">
      <Checkbox id={id} name={name} checked={checked} onCheckedChange={onChange} />
      <FieldLabel htmlFor={id} className="font-normal">
        {label}
      </FieldLabel>
    </Field>
  );
}

/** Whose requests the Agent may act on: the first choices and those ticked, the others folded. */
function FollowFields({
  follows,
  onToggle,
}: {
  follows: ReadonlyArray<Standing>;
  onToggle: (standing: Standing, checked: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  // One unticked here stays in place, to be ticked again.
  const [unticked, setUnticked] = useState<ReadonlyArray<Standing>>([]);
  const folded = followChoices.filter(
    ({ standing }, index) =>
      index >= followChoicesShown && !follows.includes(standing) && !unticked.includes(standing),
  );
  const shown = open ? followChoices : followChoices.filter((choice) => !folded.includes(choice));
  return (
    <FieldSet className="min-w-0 gap-3">
      <FieldLegend className="mb-3">Whose requests it may act on</FieldLegend>
      <FieldGroup className="gap-3">
        {shown.map(({ standing, label }) => (
          <CheckChoice
            key={standing}
            name={`follows:${standing}`}
            label={label}
            checked={follows.includes(standing)}
            onChange={(checked) => {
              if (!checked) {
                setUnticked((before) => [...before, standing]);
              }
              onToggle(standing, checked);
            }}
          />
        ))}
      </FieldGroup>
      {folded.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          className="-ml-2.5 w-fit text-muted-foreground"
          onClick={() => setOpen(!open)}
        >
          {open
            ? "Fewer choices"
            : `${folded.length} more ${folded.length === 1 ? "choice" : "choices"}`}
          <ChevronDownIcon data-icon="inline-end" className={cn(open && "rotate-180")} />
        </Button>
      )}
    </FieldSet>
  );
}

/** Live summary receipt of the Workspace, Project, and request permissions granted. */
export function ScopeAuthorityReceipt({
  workspaces,
  projects,
  state,
  className = "rounded-lg bg-muted p-4 text-sm",
}: {
  workspaces: ScopedTargets;
  projects: ScopedProjects;
  state: ScopeState;
  className?: string;
}) {
  const { accesses, publicWrite, follows } = state;

  // A Project is named only where its own grant adds to what its Workspace gives.
  const granted = (access: AccessLevel) =>
    [
      ...workspaces
        .filter(({ id }) => accesses[fieldOf("workspace", id)] === access)
        .map(({ name }) => `Workspace ${name}, with every Project in it`),
      ...projects
        .filter(
          (project) =>
            accesses[fieldOf("project", project.id)] === access &&
            isWider(access, givenTo(project, accesses)),
        )
        .map(({ name }) => `Project ${name}`),
    ].join("; ");
  const followed = followChoices.filter(({ standing }) => follows.includes(standing));

  const summary = [
    { term: "Read and write", detail: granted("write") || "Nothing" },
    { term: "Read", detail: granted("read") || "Nothing" },
    {
      term: "Public Projects",
      detail: publicWrite
        ? "Read, and write where you can and in Open Projects"
        : "Read, and write only in those granted above",
    },
    {
      term: "Acts on requests from",
      detail: followed.map(({ label }) => label).join("; ") || "Nobody",
    },
  ];

  return (
    <section aria-label="What you grant" className={className}>
      <h3 className="font-medium">What you grant</h3>
      <dl className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr] sm:gap-y-2">
        {summary.map(({ term, detail }) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="mb-2 font-medium wrap-anywhere sm:mb-0">{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * The fields of a scope: the access to each Workspace the Owner can grant, with its Projects under
 * it, writing in public Projects, and whose requests to follow. A Project shows the access it
 * really has, and says so where its Workspace gives it. Supports either internal state or a lifted
 * `controller` (used when `ScopeAuthorityReceipt` is rendered in an aside rail).
 */
export function ScopeFields({
  workspaces,
  projects,
  initial,
  controller,
}: {
  workspaces: ScopedTargets;
  projects: ScopedProjects;
  initial?: Scope | undefined;
  controller?: ScopeController | undefined;
}) {
  const internal = useScopeController(workspaces, projects, initial);
  const active = controller ?? internal;
  const { state } = active;
  const others = projects.filter(
    (project) => !workspaces.some(({ id }) => id === project.workspace_id),
  );
  const lines = (listed: ScopedProjects) =>
    listed.map((project) => (
      <ProjectAccess
        key={project.id}
        project={project}
        label={nameAmong(project, listed)}
        state={state}
        onChange={active.setAccess}
      />
    ));
  const group = "divide-y overflow-hidden rounded-xl border";

  return (
    <div className="grid min-w-0 gap-6">
      <FieldSet className="min-w-0 gap-3">
        <FieldLegend className="mb-3">What it may reach</FieldLegend>
        {workspaces.map((workspace) => {
          const name = fieldOf("workspace", workspace.id);
          const label = nameAmong(workspace, workspaces);
          return (
            <div key={workspace.id} role="group" aria-label={label} className={group}>
              <AccessSelect
                name={name}
                kind="Workspace"
                label={label}
                access={state.accesses[name] ?? "none"}
                onChange={(access) => active.setAccess(name, access)}
              />
              {lines(projects.filter((project) => project.workspace_id === workspace.id))}
            </div>
          );
        })}
        {others.length > 0 && (
          <div role="group" aria-label="Other Projects" className={group}>
            <p className="px-4 py-3 text-sm font-medium">Other Projects</p>
            {lines(others)}
          </div>
        )}
        {projects.length === 0 && (
          <FieldDescription>
            You have no Projects yet. Grant a Workspace, and it reaches the Projects created there
            later.
          </FieldDescription>
        )}
        <CheckChoice
          name="public_write"
          label="It may also write in public Projects"
          checked={state.publicWrite}
          onChange={active.setPublicWrite}
        />
      </FieldSet>
      <FollowFields follows={state.follows} onToggle={active.toggleFollow} />
    </div>
  );
}
