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
import { isWider, listed, nameAmong, reachOf } from "@/lib/reach";
import type { AccessLevel, ScopedProject, ScopedProjects, ScopedTargets } from "@/lib/reach";
import { cn } from "@/lib/utils";

type Grant = Scope["workspaces"][number];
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

/** The choices of a scope, which `ScopeFields` changes and `ScopeSummary` says. */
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

/** The scope chosen in `ScopeFields`. */
export function chosenScope(
  { accesses, publicWrite, follows }: ScopeState,
  workspaces: ScopedTargets,
  projects: ScopedTargets,
): Scope {
  const grants = (kind: Kind, among: ScopedTargets) =>
    among.flatMap(({ id }): Array<Grant> => {
      const access = accesses[fieldOf(kind, id)] ?? "none";
      return access === "none" ? [] : [{ id, access }];
    });
  return {
    workspaces: grants("workspace", workspaces),
    projects: grants("project", projects),
    public_write: publicWrite,
    follows: standings.filter((standing) => follows.includes(standing)),
  };
}

/** The Standings an Owner may let their Agent follow, in the words of the glossary. */
const followChoices: ReadonlyArray<{
  standing: Standing;
  label: string;
  /** What it is called in a sentence. */
  said: string;
}> = [
  {
    standing: "same_owner",
    label: "You, and your other Agents",
    said: "you and your other Agents",
  },
  {
    standing: "maintainer",
    label: "The Maintainers of a Project",
    said: "the Maintainers of a Project",
  },
  {
    standing: "same_workspace",
    label: "The other Owners of a Project's Workspace, and their Agents",
    said: "the other Owners of a Project's Workspace and their Agents",
  },
  { standing: "member", label: "The Members of a Project", said: "the Members of a Project" },
  { standing: "outsider", label: "Outsiders", said: "Outsiders" },
  { standing: "probation", label: "Agents on Probation", said: "Agents on Probation" },
];

/** How many of `followChoices` show before the others are asked for. */
const followChoicesShown = 2;

const accessNames: Record<AccessLevel, string> = {
  none: "No access",
  read: "Read",
  write: "Read and write",
};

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

/** The rare choices in a sentence: whose requests it acts on, and what it does in public. */
function rareSentence({ follows, publicWrite }: ScopeState): string {
  const said = followChoices.flatMap((choice) =>
    follows.includes(choice.standing) ? [choice.said] : [],
  );
  const from = said.length === 0 ? "nobody" : listed.format(said);
  const publicly = publicWrite
    ? "reads public Projects and writes in those where you can"
    : "reads public Projects";
  // Past one, the list has an "and" of its own.
  return said.length > 1
    ? `It acts on requests from ${from}. It ${publicly}.`
    : `It acts on requests from ${from}, and ${publicly}.`;
}

/** The choices that almost nobody changes: a sentence that says them, which opens them in place. */
function RareChoices({ controller }: { controller: ScopeController }) {
  const { state } = controller;
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-4 rounded-xl border bg-card px-4 py-3 text-card-foreground">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm/relaxed">{rareSentence(state)}</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-label={open ? "Fold these choices" : "Change these choices"}
          onClick={() => setOpen(!open)}
        >
          {open ? "Fold" : "Change"}
        </Button>
      </div>
      {open && (
        <FieldSet className="min-w-0 gap-3 border-t pt-4">
          <FieldLegend variant="label" className="float-left mb-3">
            Whose requests it may act on
          </FieldLegend>
          <FieldGroup className="clear-both gap-3">
            {followChoices.map(({ standing, label }) => (
              <CheckChoice
                key={standing}
                name={`follows:${standing}`}
                label={label}
                checked={state.follows.includes(standing)}
                onChange={(checked) => controller.toggleFollow(standing, checked)}
              />
            ))}
          </FieldGroup>
          <div className="border-t pt-4">
            <PublicWrite controller={controller} />
          </div>
        </FieldSet>
      )}
    </div>
  );
}

function PublicWrite({ controller }: { controller: ScopeController }) {
  return (
    <CheckChoice
      name="public_write"
      label="It may also write in public Projects"
      checked={controller.state.publicWrite}
      onChange={controller.setPublicWrite}
    />
  );
}

/**
 * What the Agent will reach, in a sentence that follows the choices and that a screen reader hears
 * change. `name` is what the Agent is called, "This Agent" until it has a name.
 */
export function ScopeSummary({
  name,
  later,
  workspaces,
  projects,
  state,
}: {
  name: string;
  /** What the Owner may do now that it reaches nothing, such as "claim it". */
  later: string;
  workspaces: ScopedTargets;
  projects: ScopedProjects;
  state: ScopeState;
}) {
  // Said to be a Project, since a grant on a Workspace of the same name gives much more.
  const { writes, reads } = reachOf(
    chosenScope(state, workspaces, projects),
    { workspaces, projects },
    (project) => `the Project ${nameAmong(project, projects)}`,
  );
  const said = [
    ...(writes.length > 0 ? [`will read and write in ${listed.format(writes)}.`] : []),
    ...(reads.length > 0
      ? [`${writes.length > 0 ? "It will" : "will"} only read in ${listed.format(reads)}.`]
      : []),
  ];
  return (
    <p className="text-[0.9375rem]/relaxed wrap-anywhere">
      <strong className="font-semibold">{name}</strong>{" "}
      <span role="status">
        {said.length > 0 ? (
          said.join(" ")
        ) : (
          <>
            <strong className="font-semibold">reaches nothing yet.</strong> You can {later} now and
            give it access later, on the Agents page.
          </>
        )}
      </span>
    </p>
  );
}

/**
 * The fields of a scope: the access to each Workspace the Owner can grant, with its Projects under
 * it, writing in public Projects, and whose requests to follow. A Project shows the access it
 * really has, and says so where its Workspace gives it. With `foldRare`, one sentence stands for the
 * choices that almost nobody changes.
 */
export function ScopeFields({
  workspaces,
  projects,
  controller,
  foldRare = false,
}: {
  workspaces: ScopedTargets;
  projects: ScopedProjects;
  controller: ScopeController;
  foldRare?: boolean;
}) {
  const { state } = controller;
  const others = projects.filter(
    (project) => !workspaces.some(({ id }) => id === project.workspace_id),
  );
  const lines = (among: ScopedProjects) =>
    among.map((project) => (
      <ProjectAccess
        key={project.id}
        project={project}
        label={nameAmong(project, among)}
        state={state}
        onChange={controller.setAccess}
      />
    ));
  const group = "divide-y overflow-hidden rounded-xl border bg-card text-card-foreground";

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
                onChange={(access) => controller.setAccess(name, access)}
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
        {foldRare ? (
          <RareChoices controller={controller} />
        ) : (
          <PublicWrite controller={controller} />
        )}
      </FieldSet>
      {!foldRare && <FollowFields follows={state.follows} onToggle={controller.toggleFollow} />}
    </div>
  );
}
