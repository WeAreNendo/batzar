import type { Meta, StoryObj } from "@storybook/react-vite";
import { EllipsisIcon, EyeIcon, ShieldAlertIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function DropdownPreview() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <EllipsisIcon data-icon="inline-start" />
        Task actions
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Lease & review</DropdownMenuLabel>
          <DropdownMenuItem>
            <EyeIcon />
            Inspect thread
          </DropdownMenuItem>
          <DropdownMenuItem>
            <ShieldAlertIcon />
            Quarantine agent
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <Trash2Icon />
          Cancel Task
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const meta = {
  title: "UI/DropdownMenu",
  component: DropdownPreview,
} satisfies Meta<typeof DropdownPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
