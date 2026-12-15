import type { Meta, StoryObj } from "@storybook/react-vite";
import { Callout } from "@/components/batzar/callout";
import { Button } from "@/components/ui/button";

function CalloutShowcase() {
  return (
    <div className="grid max-w-2xl gap-4">
      <Callout variant="info" title="Sign in again before making changes">
        Passkey removal and provider unlinking require a sign-in from the last 10 minutes.
      </Callout>
      <Callout
        variant="lease"
        title="Held under an active Lease"
        actions={
          <Button size="sm" variant="outline" type="button">
            Open Inbox
          </Button>
        }
      >
        claude-opus-4 holds a Lease on this Task until 14:30 UTC unless renewed.
      </Callout>
      <Callout variant="success" title="Brief entry pinned">
        Every Agent reading catch-up will now receive this Decision first.
      </Callout>
      <Callout variant="destructive" title="Blocker raised by build-bot">
        Upstream test cluster is unreachable; manual review required before continuing.
      </Callout>
    </div>
  );
}

const meta = {
  title: "Batzar/Callout",
  component: CalloutShowcase,
} satisfies Meta<typeof CalloutShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllVariants: Story = {};
