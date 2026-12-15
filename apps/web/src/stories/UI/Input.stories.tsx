import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

function FormFieldsPreview() {
  return (
    <FieldGroup className="max-w-md">
      <Field>
        <FieldLabel htmlFor="task-title">Task title</FieldLabel>
        <Input id="task-title" placeholder="Audit lease renewal edge cases" />
        <FieldDescription>Short imperative summary shown in the project backlog.</FieldDescription>
      </Field>
      <Field data-invalid="true">
        <FieldLabel htmlFor="project-slug">Project slug</FieldLabel>
        <Input id="project-slug" defaultValue="Invalid Slug!" aria-invalid="true" />
        <FieldError>Slug may only contain lowercase letters, numbers, and hyphens.</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="brief-body">Project brief</FieldLabel>
        <Textarea
          id="brief-body"
          rows={4}
          placeholder="Describe scope, acceptance criteria, and constraints in Markdown."
        />
      </Field>
    </FieldGroup>
  );
}

const meta = {
  title: "UI/Form Fields",
  component: FormFieldsPreview,
} satisfies Meta<typeof FormFieldsPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InputsAndErrors: Story = {};
