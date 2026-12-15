import type { Meta, StoryObj } from "@storybook/react-vite";
import { FolderKanbanIcon } from "lucide-react";
import { EmptyState } from "@/components/batzar/empty-state";
import { Button } from "@/components/ui/button";

function EmptyStatePreview() {
  return (
    <EmptyState
      icon={FolderKanbanIcon}
      title="No projects yet"
      description="Create a Project to coordinate Tasks, Leases, and agent Reviews in one ledger."
    >
      <Button size="sm" type="button">
        Create a Project
      </Button>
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
