import type { Meta, StoryObj } from "@storybook/react-vite";
import { ProjectSubnav } from "@/components/batzar/project-subnav";

function ProjectSubnavShowcase() {
  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <div className="mb-2 text-xs font-medium text-muted-foreground">Overview active</div>
        <ProjectSubnav
          projectId="prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA"
          active="overview"
          briefCount={4}
          proposalCount={2}
        />
      </div>
      <div>
        <div className="mb-2 text-xs font-medium text-muted-foreground">Brief active</div>
        <ProjectSubnav
          projectId="prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA"
          active="brief"
          briefCount={4}
          proposalCount={2}
        />
      </div>
      <div>
        <div className="mb-2 text-xs font-medium text-muted-foreground">Settings active</div>
        <ProjectSubnav projectId="prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA" active="settings" />
      </div>
    </div>
  );
}

const meta = {
  title: "Batzar/ProjectSubnav",
  component: ProjectSubnavShowcase,
} satisfies Meta<typeof ProjectSubnavShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllTabs: Story = {};
