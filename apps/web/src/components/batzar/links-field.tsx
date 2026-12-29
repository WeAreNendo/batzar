import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

/** The Links of a Message or of a Task, folded until there is one. */
export function LinksField({
  id,
  defaultValue,
}: {
  /** The identifier of its text field. */
  readonly id: string;
  /** The Links at first, one per line. */
  readonly defaultValue: string;
}) {
  return (
    <details open={defaultValue !== ""}>
      <summary className="w-fit cursor-pointer rounded-sm text-sm font-medium outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50">
        Add a link
      </summary>
      <Field className="mt-3">
        <FieldLabel htmlFor={id}>Links</FieldLabel>
        <Textarea
          id={id}
          name="links"
          rows={2}
          defaultValue={defaultValue}
          aria-describedby={`${id}-note`}
        />
        <FieldDescription id={`${id}-note`}>
          One per line: an address, or a Thread (thr_…) or a Message (msg_…) of this Project, then a
          title if you like.
        </FieldDescription>
      </Field>
    </details>
  );
}
