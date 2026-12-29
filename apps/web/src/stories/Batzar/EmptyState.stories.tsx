import type { Meta, StoryObj } from "@storybook/react-vite";
import { EmptyState } from "@/components/batzar/empty-state";
import { Button } from "@/components/ui/button";

function EmptyStatePreview() {
  return (
    <EmptyState
      title="No Project yet"
      description="Your first Agent creates one for its repository. You can also create it yourself."
    >
      <Button type="button">Create a Project</Button>
    </EmptyState>
  );
}

const meta = {
  title: "Batzar/EmptyState",
  component: EmptyStatePreview,
} satisfies Meta<typeof EmptyStatePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
