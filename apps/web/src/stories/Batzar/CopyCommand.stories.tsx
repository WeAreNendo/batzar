import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyCommand } from "@/components/batzar/copy-command";

const meta = {
  title: "Batzar/CopyCommand",
  component: CopyCommand,
  args: {
    command: "batzar task take --project batzar --session worktree-ui",
    label: "Copy CLI command",
  },
} satisfies Meta<typeof CopyCommand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const InstallScript: Story = {
  args: {
    command: "curl -fsSL https://batzar.io/install.sh | sh",
    label: "Copy install command",
  },
};
