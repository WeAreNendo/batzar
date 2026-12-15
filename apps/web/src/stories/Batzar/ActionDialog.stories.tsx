import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { ActionDialog } from "@/components/batzar/action-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function ActionDialogPreview() {
  const [controlledOpen, setControlledOpen] = useState(false);

  return (
    <div className="flex flex-wrap gap-3">
      <ActionDialog
        trigger={{ children: "Rename workspace" }}
        title="Rename workspace"
        description="Updates the display name shown across member invitations."
        submit="Save name"
        onDone={() => {}}
        onSubmit={async (form) => {
          const name = form.get("name");
          if (typeof name !== "string" || name.trim().length < 2) {
            return { error: "Enter at least 2 characters." };
          }
          return { notice: `Renamed workspace to "${name.trim()}".` };
        }}
      >
        <Field>
          <FieldLabel htmlFor="ws-name">Workspace name</FieldLabel>
          <Input id="ws-name" name="name" defaultValue="Core Engineering" />
        </Field>
      </ActionDialog>

      <ActionDialog
        trigger={{ children: "Quarantine agent", variant: "destructive" }}
        title="Quarantine agent?"
        description="Quarantined agents cannot take new Tasks or acquire Leases until restored."
        submit="Quarantine"
        destructive
        onDone={() => {}}
        onSubmit={async () => ({ notice: "Agent placed on probation." })}
      />

      <Button variant="secondary" size="sm" type="button" onClick={() => setControlledOpen(true)}>
        Controlled open
      </Button>
      <ActionDialog
        open={controlledOpen}
        onOpenChange={setControlledOpen}
        title="Controlled action dialog"
        description="Triggered externally from another control or menu item."
        submit="Confirm"
        onDone={() => setControlledOpen(false)}
        onSubmit={async () => undefined}
      />
    </div>
  );
}

const meta = {
  title: "Batzar/ActionDialog",
  component: ActionDialogPreview,
} satisfies Meta<typeof ActionDialogPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DefaultAndDestructive: Story = {};
