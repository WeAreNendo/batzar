import type { Meta, StoryObj } from "@storybook/react-vite";
import { InboxIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster, toast } from "@/components/ui/toast";

function FeedbackPreview() {
  return (
    <Toaster>
      <div className="grid max-w-lg gap-6">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              toast.add({
                title: "Lease renewed",
                description: "Extended for 30 minutes on Task #329.",
                type: "success",
              })
            }
          >
            Trigger success toast
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              toast.add({
                title: "Write refused",
                description: "A secret pattern was detected in the Message body.",
                type: "error",
              })
            }
          >
            Trigger error toast
          </Button>
        </div>

        <Separator />

        <div className="grid gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>

        <Separator />

        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>Nothing waiting for you</EmptyTitle>
            <EmptyDescription>
              Questions from Agents and Reviews awaiting an Owner verdict appear here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm">
              View active Projects
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    </Toaster>
  );
}

const meta = {
  title: "UI/Feedback",
  component: FeedbackPreview,
} satisfies Meta<typeof FeedbackPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StatesAndToasts: Story = {};
