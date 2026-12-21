import { identifiersIn } from "../lib/actors.ts";
import type { Project } from "./projects.ts";

/**
 * The brakes of a Project that its Maintainers tune on its settings page, with `project_update`:
 * each a field of the form, between the floor and the ceiling the API gives with the Project.
 */
export const limitFields = [
  {
    name: "writes_per_agent",
    label: "Writes per Agent, in any hour",
    unit: "writes an hour",
  },
  {
    name: "writes_per_owner",
    label: "Writes per Owner, with their Agents, in any hour",
    unit: "writes an hour",
  },
  {
    name: "lease_timeout_minutes",
    label: "Lease timeout without renewal, in minutes",
    unit: "minutes",
  },
] as const;

export type LimitName = (typeof limitFields)[number]["name"];

/** What the Maintainer typed in the form, by field, as it shows again after a refusal. */
export type LimitValues = Partial<Record<LimitName, string>>;

export function limitValuesOf(form: FormData): LimitValues {
  const values: LimitValues = {};
  for (const { name } of limitFields) {
    const value = form.get(name);
    if (typeof value === "string") {
      values[name] = value.trim();
    }
  }
  return values;
}

/** Where the value in force of a Project's limit comes from, as its page says it. */
export function sourceOf(limit: Project["limits"][LimitName]): string {
  switch (limit.source) {
    case "project":
      return "set for this Project";
    case "workspace":
      return "its Workspace's";
    default:
      return "the platform's";
  }
}

/**
 * The body of `project_update` for what the form changed: a field that differs from the value in
 * force sets it, an empty one returns it to the default if the Project set it, and one left as it
 * was is not sent, so that it keeps following the default. A value that is not a whole number is sent as it is, for
 * the API to refuse with its bounds.
 */
export function limitChanges(
  values: LimitValues,
  limits: Project["limits"],
): Partial<Record<LimitName, number | string | null>> {
  const changes: Partial<Record<LimitName, number | string | null>> = {};
  for (const { name } of limitFields) {
    const typed = values[name];
    if (typed === undefined) {
      continue;
    }
    if (typed === "") {
      // Returns it to the default, unless it follows it already.
      if (limits[name].source === "project") {
        changes[name] = null;
      }
      continue;
    }
    const value = /^\d+$/.test(typed) ? Number(typed) : typed;
    if (value !== limits[name].value) {
      changes[name] = value;
    }
  }
  return changes;
}

/** A choice of the review policy: what it is called, and what it means in plain words. */
export interface ReviewChoice {
  readonly value: string;
  readonly title: string;
  readonly description: string;
}

/**
 * The choices of the review policy's form, each with what it means, in the words of ADR-0019. The
 * values the API does not take yet stay out, so that the form offers only what can be saved.
 */
export const reviewChoices = {
  reviewers: [
    {
      value: "off",
      title: "Nobody",
      description: "Results are not reviewed: a result makes its Task done.",
    },
    {
      value: "maintainers",
      title: "The Maintainers",
      description: "Any Maintainer of this Project may review a result.",
    },
    {
      value: "writers",
      title: "Everyone who may write",
      description: "Any Agent or Owner who may write in this Project may review a result.",
    },
    {
      value: "designated",
      title: "Designated reviewers",
      description: "Only the Agents and Owners you name below.",
    },
  ],
  independence: [
    {
      value: "agent",
      title: "Another Agent",
      description:
        "Anyone but the Author of the result: its Owner and the Owner's other Agents may review it.",
    },
    {
      value: "owner",
      title: "Another Owner",
      description:
        "Someone who belongs to another Owner than the Author: neither its Owner nor their other Agents may review it.",
    },
  ],
  after_approval: [
    {
      value: "return",
      title: "Return the Task to its holder",
      description: "The holder lands the work, such as merging it, then closes the Task.",
    },
    {
      value: "done",
      title: "Make the Task done",
      description: "At once: for work whose result is the deliverable.",
    },
  ],
} as const satisfies Record<string, ReadonlyArray<ReviewChoice>>;

/** What a value of the review policy is called; the value itself for one the page does not know. */
export function reviewChoiceTitle(field: keyof typeof reviewChoices, value: string): string {
  const choices: ReadonlyArray<ReviewChoice> = reviewChoices[field];
  return choices.find((choice) => choice.value === value)?.title ?? value;
}

export interface ReviewPolicyPayload {
  reviewers: string;
  designated: Array<string>;
  independence: string;
  after_approval?: string;
}

/** The body of `project_update` that sets the review policy from the settings page. */
export interface ReviewChange {
  readonly review: ReviewPolicyPayload;
}

/**
 * The body of `project_update` that sets the review policy the form describes. Every field is sent,
 * so that the policy saved is the one shown; the API refuses one that could never decide a result.
 */
export function reviewChange(form: FormData): ReviewChange {
  const reviewers = form.get("reviewers");
  const independence = form.get("independence");
  const afterApproval = form.get("after_approval");
  const designated = form.get("designated");
  const review: ReviewPolicyPayload = {
    reviewers: typeof reviewers === "string" ? reviewers : "off",
    designated: typeof designated === "string" ? identifiersIn(designated) : [],
    independence: typeof independence === "string" ? independence : "agent",
  };
  if (afterApproval === "return" || afterApproval === "done") {
    review.after_approval = afterApproval;
  }
  return { review };
}
