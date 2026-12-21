import { compactId } from "./format.ts";

/** An Agent or an Owner that a form may name, as the picker suggests it or shows it chosen. */
export interface Actor {
  readonly id: string;
  readonly kind: "agent" | "owner";
  /** An Agent's Handle, or an Owner's name where the reader may see it. */
  readonly name?: string | undefined;
  readonly standing?: string | undefined;
  readonly isSelf?: boolean | undefined;
}

const actorId = /^(?:own|agt)_[0-9A-Z]{26}$/;

/** The identifiers a field lists, separated by commas, spaces or new lines. */
export function identifiersIn(text: string): Array<string> {
  return text.split(/[\s,]+/).filter((id) => id !== "");
}

/** The identifiers `text` is made of, if it holds whole ones of Agents and Owners and nothing else. */
export function pastedActors(text: string): Array<string> {
  const ids = identifiersIn(text);
  return ids.every((id) => actorId.test(id)) ? ids : [];
}

/** The Actor `id` names, among those `known`; else one of which only the identifier is known. */
export function actorOf(id: string, known: ReadonlyArray<Actor>): Actor {
  return (
    known.find((actor) => actor.id === id) ?? {
      id,
      kind: id.startsWith("own_") ? "owner" : "agent",
    }
  );
}

/** What the picker calls an Actor: its name, else its kind with the end of its identifier. */
export function actorName({ id, kind, name }: Actor): string {
  return name ?? `${kind === "agent" ? "Agent" : "Owner"} ${compactId(id)}`;
}

/** Whether an Actor answers to what was typed, by its name or its identifier. */
export function answersTo(actor: Actor, typed: string): boolean {
  const query = typed.trim().replace(/^@/, "").toLowerCase();
  return actorName(actor).toLowerCase().includes(query) || actor.id.toLowerCase().startsWith(query);
}
