import type { Meta, StoryObj } from "@storybook/react-vite";
import { Mark, Wordmark } from "@/components/batzar/wordmark";

const meta = {
  title: "Batzar/Wordmark",
  component: Wordmark,
  args: {
    href: "/home",
  },
} satisfies Meta<typeof Wordmark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Marks: Story = {
  render: () => (
    <div className="flex items-center gap-6">
      <Mark size={18} />
      <Mark size={24} />
      <Mark size={36} />
    </div>
  ),
};
