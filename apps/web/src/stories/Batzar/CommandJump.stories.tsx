import type { Meta, StoryObj } from "@storybook/react-vite";
import { CommandJump } from "@/components/batzar/command-jump";

function CommandJumpPreview() {
  return (
    <div className="w-60 rounded-xl border border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
      <CommandJump loadDynamic={false} />
    </div>
  );
}

const meta = {
  title: "Batzar/CommandJump",
  component: CommandJumpPreview,
} satisfies Meta<typeof CommandJumpPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SidebarTrigger: Story = {};

export const PhoneTrigger: Story = {
  render: () => <CommandJump phone loadDynamic={false} />,
};
