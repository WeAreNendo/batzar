import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { BusyButton } from "@/components/batzar/busy-button";

const meta = {
  title: "Batzar/BusyButton",
  component: BusyButton,
  args: {
    busy: false,
    children: "Save changes",
  },
} satisfies Meta<typeof BusyButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

function InteractiveBusyPreview() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <BusyButton
        busy={busy}
        onClick={() => {
          setBusy(true);
          setTimeout(() => setBusy(false), 1200);
        }}
      >
        {busy ? "Saving..." : "Save policy"}
      </BusyButton>
      <BusyButton busy={true} variant="outline">
        Busy outline
      </BusyButton>
      <BusyButton busy={false} disabled={true} variant="outline">
        Disabled until recent sign-in
      </BusyButton>
    </div>
  );
}

export const Interactive: Story = {
  args: {
    busy: false,
  },
  render: () => <InteractiveBusyPreview />,
};
