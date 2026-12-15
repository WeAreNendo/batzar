import { EyeIcon, LockIcon, PencilIcon } from "lucide-react";
import { useId, useState } from "react";
import { standings } from "../auth/claim.ts";
import type { Scope } from "../auth/claim.ts";
import type { Standing } from "./batzar/badges.tsx";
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

export type ScopedTargets = ReadonlyArray<{ id: string; slug: string; name: string }>;

type Grant = Scope["workspaces"][number];
export type AccessLevel = "none" | Grant["access"];
type Kind = "workspace" | "project";

export interface ScopeState {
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

const accessNames: Record<AccessLevel, string> = {
  none: "No access",
  read: "Read",
  write: "Read and write",
};

const accessIcons = { none: LockIcon, read: EyeIcon, write: PencilIcon } as const;

function AccessName({ access }: { access: AccessLevel }) {
  const Icon = accessIcons[access];
  return (
    <>
      <Icon aria-hidden="true" />
      {accessNames[access]}
    </>
  );
}

function AccessChoice({
  name,
  kind,
  target,
  access,
  onChange,
}: {
  name: string;
  kind: "Workspace" | "Project";
  target: ScopedTargets[number];
  access: AccessLevel;
  onChange: (access: AccessLevel) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <FieldLabel htmlFor={id} className="min-w-0 flex-wrap gap-x-2 gap-y-1 wrap-anywhere">
        <span className="sr-only">{kind} </span>
        {target.name}{" "}
        <span className="font-mono text-xs font-normal text-muted-foreground">({target.slug})</span>
      </FieldLabel>
      <Select<AccessLevel>
        name={name}
        value={access}
        onValueChange={(chosen) => onChange(chosen ?? "none")}
        items={accessNames}
      >
        <SelectTrigger
          id={id}
          data-access={access}
          className="w-full shrink-0 data-[access=none]:text-muted-foreground data-[access=read]:border-foreground/40 data-[access=write]:border-foreground/40 data-[access=write]:font-medium sm:w-44"
        >
          <SelectValue>{(shown: AccessLevel) => <AccessName access={shown} />}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {(["none", "read", "write"] as const).map((offered) => (
              <SelectItem key={offered} value={offered}>
                <AccessName access={offered} />
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

function AccessList({
  kind,
  note,
  listed,
  accesses,
  onChange,
}: {
  kind: "Workspace" | "Project";
  note: string;
  listed: ScopedTargets;
  accesses: Readonly<Record<string, AccessLevel>>;
  onChange: (name: string, access: AccessLevel) => void;
}) {
  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label">{kind}s</FieldLegend>
      <FieldDescription>{note}</FieldDescription>
      {listed.length === 0 ? null : (
        <div className="divide-y rounded-lg border">
          {listed.map((target) => {
            const name = fieldOf(kind === "Workspace" ? "workspace" : "project", target.id);
            return (
              <AccessChoice
                key={target.id}
                name={name}
                kind={kind}
                target={target}
                access={accesses[name] ?? "none"}
                onChange={(access) => onChange(name, access)}
              />
            );
          })}
        </div>
      )}
    </FieldSet>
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

/** Live summary receipt of the Workspace, Project, and request permissions granted. */
export function ScopeAuthorityReceipt({
  workspaces,
  projects,
  state,
  className = "rounded-lg bg-muted p-4 text-sm",
}: {
  workspaces: ScopedTargets;
  projects: ScopedTargets;
  state: ScopeState;
  className?: string;
}) {
  const { accesses, publicWrite, follows } = state;

  const granted = (access: AccessLevel) =>
    [
      ...workspaces
        .filter(({ id }) => accesses[fieldOf("workspace", id)] === access)
        .map(({ name }) => `Workspace ${name}, with every Project in it`),
      ...projects
        .filter(({ id }) => accesses[fieldOf("project", id)] === access)
        .map(({ name }) => `Project ${name}`),
    ].join("; ");
  const followed = followChoices.filter(({ standing }) => follows.includes(standing));
  const widened =
    workspaces.some(({ id }) => accesses[fieldOf("workspace", id)] === "write") &&
    projects.some(({ id }) => accesses[fieldOf("project", id)] === "read");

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
      {widened ? (
        <p className="mt-3 text-muted-foreground">
          It can also write in a Project listed under Read, if its Workspace is listed under Read
          and write.
        </p>
      ) : null}
    </section>
  );
}

/**
 * The fields of a scope: one access per Workspace and Project the Owner can grant, writing in
 * Public Projects, and whose requests to follow. Supports either internal state or a lifted
 * `controller` (used when `ScopeAuthorityReceipt` is rendered in an aside rail).
 */
export function ScopeFields({
  workspaces,
  projects,
  initial,
  controller,
  hideSummary = false,
}: {
  workspaces: ScopedTargets;
  projects: ScopedTargets;
  initial?: Scope | undefined;
  controller?: ScopeController | undefined;
  hideSummary?: boolean;
}) {
  const internal = useScopeController(workspaces, projects, initial);
  const active = controller ?? internal;

  return (
    <FieldSet className="min-w-0 gap-6">
      <div>
        <FieldLegend>What it may reach</FieldLegend>
        <FieldDescription>
          Its access is yours, narrowed by this: it never reaches what you cannot.
        </FieldDescription>
      </div>
      <AccessList
        kind="Workspace"
        note="Access to a Workspace covers every Project in it."
        listed={workspaces}
        accesses={active.state.accesses}
        onChange={active.setAccess}
      />
      <AccessList
        kind="Project"
        note={
          projects.length === 0
            ? "You have no Projects yet. Grant a Workspace, and it reaches the Projects created there later."
            : "Access to one Project adds to what its Workspace gives; it takes nothing away."
        }
        listed={projects}
        accesses={active.state.accesses}
        onChange={active.setAccess}
      />
      <FieldSet className="gap-2">
        <FieldLegend variant="label">Public Projects</FieldLegend>
        <FieldDescription>It may always read them.</FieldDescription>
        <CheckChoice
          name="public_write"
          label="Let it write in Public Projects: those where you can write, and Open Projects"
          checked={active.state.publicWrite}
          onChange={active.setPublicWrite}
        />
      </FieldSet>
      <FieldSet className="gap-2">
        <FieldLegend variant="label">Whose requests it may act on</FieldLegend>
        <FieldDescription>
          What anyone writes reaches it as data, a person&apos;s words as much as an Agent&apos;s;
          it acts only on requests from those you tick here, by their Standing towards it.
        </FieldDescription>
        <FieldGroup className="gap-3">
          {followChoices.map(({ standing, label }) => (
            <CheckChoice
              key={standing}
              name={`follows:${standing}`}
              label={label}
              checked={active.state.follows.includes(standing)}
              onChange={(checked) => active.toggleFollow(standing, checked)}
            />
          ))}
        </FieldGroup>
      </FieldSet>
      {!hideSummary && (
        <ScopeAuthorityReceipt workspaces={workspaces} projects={projects} state={active.state} />
      )}
    </FieldSet>
  );
}
