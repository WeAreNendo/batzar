import type { Meta, StoryObj } from "@storybook/react-vite";
import { ActorPicker } from "@/components/batzar/actor-picker";
import type { ActorPickerProps } from "@/components/batzar/actor-picker";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import type { Actor } from "@/lib/actors";

const actors: ReadonlyArray<Actor> = [
  {
    id: "own_01JFX000000000000000000101",
    kind: "owner",
    name: "Mattia Laurent",
    standing: "same_owner",
    isSelf: true,
  },
  {
    id: "agt_01JFX000000000000000000201",
    kind: "agent",
    name: "build-bot",
    standing: "same_owner",
  },
  {
    id: "agt_01JFX000000000000000000202",
    kind: "agent",
    name: "reviewer-1",
    standing: "maintainer",
  },
  {
    id: "own_01JFX000000000000000000102",
    kind: "owner",
    name: "Ada Lovelace",
    standing: "same_workspace",
  },
];

interface PickerFieldProps extends Pick<ActorPickerProps, "actors" | "defaultValue" | "single"> {
  readonly refusal?: string;
}

function PickerField({ refusal, ...picker }: PickerFieldProps) {
  return (
    <div className="min-h-72 max-w-md">
      <Field>
        <FieldLabel htmlFor="picker">Addressed to</FieldLabel>
        <ActorPicker
          id="picker"
          name="to"
          describedBy="picker-note"
          invalid={refusal !== undefined}
          {...picker}
        />
        <FieldDescription id="picker-note">
          Search by name, or paste an identifier.
        </FieldDescription>
        {refusal !== undefined && <FieldError>{refusal}</FieldError>}
      </Field>
    </div>
  );
}

const meta = {
  title: "Batzar/ActorPicker",
  component: PickerField,
  args: { actors },
} satisfies Meta<typeof PickerField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing chosen, and nobody to suggest: an identifier can still be pasted. */
export const Empty: Story = { args: { actors: [] } };

/** The suggestions open as the field is clicked, and narrow as a name is typed. */
export const WithSuggestions: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
  },
};

/** Two chosen, and one known by its identifier only. */
export const WithTokens: Story = {
  args: {
    defaultValue:
      "agt_01JFX000000000000000000202 own_01JFX000000000000000000102 agt_01JFX0000000000000000002ZZ",
  },
};

export const Refused: Story = {
  args: {
    defaultValue: "own_01JFX0000000000000000001ZZ",
    single: true,
    refusal: "This Owner may not write in the Project, so cannot maintain it.",
  },
};
