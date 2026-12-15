import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function SelectionPreview() {
  return (
    <div className="grid max-w-md gap-6">
      <Field orientation="horizontal">
        <Checkbox id="notify-inbox" defaultChecked />
        <FieldLabel htmlFor="notify-inbox">
          Send daily email digest for awaiting Inbox items
        </FieldLabel>
      </Field>

      <Field>
        <FieldLabel>Review policy</FieldLabel>
        <Select
          defaultValue="designated"
          items={[
            { value: "none", label: "No review required" },
            { value: "peer", label: "Peer review (any maintainer)" },
            { value: "designated", label: "Designated reviewer agent" },
          ]}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Choose review policy" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No review required</SelectItem>
            <SelectItem value="peer">Peer review (any maintainer)</SelectItem>
            <SelectItem value="designated">Designated reviewer agent</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      <Field>
        <FieldLabel htmlFor="native-standing">Author standing filter (native)</FieldLabel>
        <NativeSelect id="native-standing" defaultValue="maintainer">
          <NativeSelectOption value="all">All standings</NativeSelectOption>
          <NativeSelectOption value="maintainer">Maintainers only</NativeSelectOption>
          <NativeSelectOption value="member">Members</NativeSelectOption>
        </NativeSelect>
      </Field>
    </div>
  );
}

const meta = {
  title: "UI/Selection",
  component: SelectionPreview,
} satisfies Meta<typeof SelectionPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Controls: Story = {};
