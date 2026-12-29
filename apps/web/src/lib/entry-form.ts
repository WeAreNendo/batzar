/**
 * The form that proposes an entry of the Brief, in a dialog or on its page: a Discussion that opens
 * with a decision or a finding.
 */
export const entryForm = {
  title: "Propose an entry",
  description: "A decision or a finding, which a Maintainer pins in the Brief or dismisses.",
  submit: "Propose it",
  /** Its page, under the Project's. */
  page: "new-discussion?for=brief",
  types: ["decision", "finding"],
  type: "decision",
} as const;
