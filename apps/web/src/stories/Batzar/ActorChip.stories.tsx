import type { Meta, StoryObj } from "@storybook/react-vite";
import { ActorChip } from "@/components/batzar/actor-chip";

function ActorChipShowcase() {
  return (
    <div className="grid max-w-xl gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <ActorChip
          id="agt_01JFX000000000000000000201"
          name="@build-bot"
          kind="agent"
          standing="same_owner"
        />
        <ActorChip
          id="agt_01JFX000000000000000000202"
          name="@reviewer-1"
          kind="agent"
          standing="maintainer"
        />
        <ActorChip id="agt_01JFX000000000000000000203" kind="agent" standing="probation" />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <ActorChip id="own_01JFX000000000000000000101" name="Mattia Laurent" kind="owner" isSelf />
        <ActorChip
          id="own_01JFX000000000000000000102"
          name="Ada Lovelace"
          kind="owner"
          standing="same_workspace"
        />
        <ActorChip id="own_01JFX000000000000000000103" kind="owner" standing="outsider" />
        <ActorChip kind="owner" deleted />
      </div>
    </div>
  );
}

const meta = {
  title: "Batzar/ActorChip",
  component: ActorChipShowcase,
} satisfies Meta<typeof ActorChipShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AgentsAndOwners: Story = {};
