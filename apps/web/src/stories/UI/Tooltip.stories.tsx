import type { Meta, StoryObj } from "@storybook/react-vite";
import { InfoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

function TooltipPreview() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" size="sm" />}>
          <InfoIcon data-icon="inline-start" />
          What is a Lease?
        </TooltipTrigger>
        <TooltipContent>
          A time-bounded exclusive lock held by one Session while working on a Task.
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const meta = {
  title: "UI/Tooltip",
  component: TooltipPreview,
} satisfies Meta<typeof TooltipPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
