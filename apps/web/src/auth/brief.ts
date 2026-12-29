import { isIdentifier } from "./projects.ts";
import type { BriefEntry, Proposal } from "./projects.ts";
import { messageText, messageTitle } from "../lib/message-markdown.ts";

/**
 * What the signed-in Owner does to the Brief from its page, through the same `/v1` operations as
 * a Maintainer Agent's: `brief_pin`, `brief_replace`, `brief_unpin` and `proposal_dismiss`. Only
 * the Project's Maintainers may; the page offers the forms to them alone, and the API refuses anyone else with
 * `not_maintainer`. Only identifiers go into a path, so that no value of a form leads elsewhere.
 */

/** The most entries a Brief holds: past it, a pin is refused with `brief_full` (docs/spec.md). */
export const maxBriefEntries = 50;

/** The most characters of a Message that an entry of the Brief shows. */
const shownCharacters = 1000;

/** The intents of the forms of the Brief's page that change the Brief. */
const briefIntents = ["pin", "replace", "unpin", "dismiss"] as const;

/** Whether a form of the Brief's page changes the Brief, rather than writing a proposal. */
export function keepsBrief(form: FormData): boolean {
  return (briefIntents as ReadonlyArray<unknown>).includes(form.get("intent"));
}

/** A write of the API that changes the Brief, as `writeAsOwner` sends it with its key. */
export interface BriefWrite {
  readonly method: "POST" | "DELETE";
  readonly path: string;
  readonly body?: unknown;
}

function identifierOf(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" && isIdentifier(value) ? value : "missing";
}

/** The write of the API that a form of the Brief's page asks for. */
export function briefWrite(form: FormData, projectId: string): BriefWrite {
  const brief = `/v1/projects/${projectId}/brief`;
  const message = identifierOf(form, "message_id");
  const entry = identifierOf(form, "entry_id");
  switch (form.get("intent")) {
    case "pin":
      return { method: "POST", path: brief, body: { message_id: message } };
    case "replace":
      return { method: "POST", path: `${brief}/${entry}/replace`, body: { message_id: message } };
    case "unpin":
      return { method: "DELETE", path: `${brief}/${entry}` };
    case "dismiss":
      return { method: "POST", path: `/v1/projects/${projectId}/proposals/${message}/dismiss` };
    default:
      throw new Error("This form changes no Brief: ask `keepsBrief` first.");
  }
}

/** What a proposal is, in a word: a correction of a pinned entry, or a decision or a finding. */
export type ProposalKind = "Correction" | "Decision" | "Finding";

/** A proposal as the page lists it: what it is, its title and, once open, what it says or changes. */
export interface ProposalRow {
  readonly proposal: Proposal;
  readonly kind: ProposalKind;
  readonly title: string;
  /** Its content, without a heading that its title repeats; none for a correction. */
  readonly body: string | undefined;
  /** What a correction changes. */
  readonly correction: Correction | undefined;
}

export interface Correction {
  /** The pinned entry it corrects. */
  readonly entry: BriefEntry;
  /** Both texts, without Markdown marks. */
  readonly before: string;
  readonly after: string;
  /** Whether both are cut where the Brief cuts the entry. */
  readonly cut: boolean;
}

function correctionOf(entry: BriefEntry, body: string): Correction | undefined {
  if (entry.body === undefined) {
    return undefined;
  }
  // Against the start of an entry, the rest of the correction would read as added.
  const compared = entry.truncated === true ? excerpt(body) : { text: body, cut: false };
  return {
    entry,
    before: messageText(entry.body),
    after: messageText(compared.text),
    cut: entry.truncated === true,
  };
}

/** The proposals as the page lists them: the corrections of a pinned entry first, then their order. */
export function proposalRows(
  entries: ReadonlyArray<BriefEntry>,
  proposals: ReadonlyArray<Proposal>,
): ReadonlyArray<ProposalRow> {
  const corrected = new Map(entries.map((entry) => [entry.superseded_by, entry] as const));
  const rows = proposals.map((proposal): ProposalRow => {
    const entry = corrected.get(proposal.id);
    const { title, rest } = messageTitle(proposal.body ?? "");
    const correction =
      entry === undefined || proposal.body === undefined
        ? undefined
        : correctionOf(entry, proposal.body);
    return {
      proposal,
      kind:
        entry !== undefined ? "Correction" : proposal.type === "decision" ? "Decision" : "Finding",
      title: title ?? "Without a title",
      body: correction === undefined && proposal.body !== undefined ? rest : undefined,
      correction,
    };
  });
  return [
    ...rows.filter((row) => row.kind === "Correction"),
    ...rows.filter((row) => row.kind !== "Correction"),
  ];
}

/** The part of the page that shows after a change, and that takes the focus. */
export const pinnedSection = "entries";

/**
 * Where the page goes once the Brief is changed: to what its form names next, a proposal, which opens,
 * or an entry, else to the pinned entries. `page` may hold a query, which it keeps.
 */
export function afterChange(form: FormData, page: string, made?: string): string {
  const named = made ?? form.get("next");
  const next = typeof named === "string" && isIdentifier(named) ? named : undefined;
  if (next === undefined) {
    return `${page}#${pinnedSection}`;
  }
  const opens = next.startsWith("msg_") ? `${page.includes("?") ? "&" : "?"}open=${next}` : "";
  return `${page}${opens}#${next}`;
}

/** The first characters of a body, and whether it was cut, by characters and never inside one. */
function excerpt(body: string): { text: string; cut: boolean } {
  const characters = Array.from(body);
  return characters.length > shownCharacters
    ? { text: characters.slice(0, shownCharacters).join(""), cut: true }
    : { text: body, cut: false };
}
