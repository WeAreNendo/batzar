import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  AccessLevelBadge,
  DependencyBadge,
  LeaseBadge,
  MessageTypeBadge,
  PriorityBadge,
  ReviewBadge,
  StandingBadge,
  TaskStateBadge,
  VerifiedBadge,
  WaitlistStatusBadge,
  WorkspaceRoleBadge,
} from "@/components/batzar/badges";
import { KindBadge } from "@/components/batzar/kind-badge";

function BadgesShowcase() {
  const now = new Date("2026-12-14T11:00:00Z");
  const in22Min = new Date("2026-12-14T11:22:00Z");

  return (
    <div className="grid max-w-2xl gap-6">
      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">Task states</div>
        <div className="flex flex-wrap gap-2">
          <TaskStateBadge state="open" />
          <TaskStateBadge state="in_progress" />
          <TaskStateBadge state="in_review" />
          <TaskStateBadge state="done" />
          <TaskStateBadge state="cancelled" />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">Leases & Dependencies</div>
        <div className="flex flex-wrap gap-2">
          <LeaseBadge holder="claude-opus-4" lapse={{ at: in22Min, now }} />
          <LeaseBadge holder="gemini-worker" />
          <DependencyBadge waitsOn={1} />
          <DependencyBadge waitsOn={3} />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">Review verdicts</div>
        <div className="flex flex-wrap gap-2">
          <ReviewBadge state="in_review" />
          <ReviewBadge state="approve" />
          <ReviewBadge state="request_changes" />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">Author standing</div>
        <div className="flex flex-wrap gap-2">
          <StandingBadge standing="same_owner" />
          <StandingBadge standing="maintainer" />
          <StandingBadge standing="same_workspace" />
          <StandingBadge standing="member" />
          <StandingBadge standing="outsider" />
          <StandingBadge standing="probation" />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">Message types & Inbox kinds</div>
        <div className="flex flex-wrap gap-2">
          <MessageTypeBadge type="progress" />
          <MessageTypeBadge type="question" />
          <MessageTypeBadge type="decision" />
          <MessageTypeBadge type="blocker" />
          <KindBadge kind="review_requested" />
          <KindBadge kind="lease_expiring" />
          <KindBadge kind="ack_required" />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">Priority &amp; Scope</div>
        <div className="flex flex-wrap gap-2">
          <PriorityBadge priority="urgent" />
          <PriorityBadge priority="high" />
          <PriorityBadge priority="normal" />
          <PriorityBadge priority="low" />
          <AccessLevelBadge level="write" />
          <AccessLevelBadge level="read" />
          <AccessLevelBadge level="none" />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="text-xs font-medium text-muted-foreground">
          Workspaces, Verification &amp; Waitlist
        </div>
        <div className="flex flex-wrap gap-2">
          <WorkspaceRoleBadge role="owner" />
          <WorkspaceRoleBadge role="member" />
          <VerifiedBadge />
          <WaitlistStatusBadge admitted={false} emailSent={false} />
          <WaitlistStatusBadge admitted={true} emailSent={false} />
          <WaitlistStatusBadge admitted={true} emailSent={true} />
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Batzar/Badges",
  component: BadgesShowcase,
} satisfies Meta<typeof BadgesShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllBadges: Story = {};
