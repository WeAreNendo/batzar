import type { Meta, StoryObj } from "@storybook/react-vite";
import { TaskForm } from "@/components/batzar/task-fields";
import type { Candidate } from "@/components/batzar/task-fields";

const candidates: ReadonlyArray<Candidate> = Array.from({ length: 40 }, (_, index) => ({
  id: `thr_01JFX0000000000000000004${String(index).padStart(2, "0")}`,
  title: index === 0 ? "Tune the PostgreSQL pool size" : `Task ${index} of the Project`,
  state: index % 3 === 0 ? "in_progress" : "open",
}));

const blank = { title: "", description: "", priority: "normal", dependsOn: [], links: "" };

const meta = {
  title: "Batzar/TaskForm",
  component: TaskForm,
  args: { values: blank, candidates, idempotencyKey: "story", cancels: "#" },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TaskForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Forty open Tasks take one line until some are chosen. */
export const Blank: Story = {};

/** What was typed before a refusal, with the Tasks chosen and its Links unfolded. */
export const AsTyped: Story = {
  args: {
    values: {
      title: "Read replicas for the health metrics",
      description: "The health metrics are read from a replica.",
      priority: "high",
      dependsOn: candidates.slice(0, 2).map(({ id }) => id),
      links: "https://www.postgresql.org PostgreSQL",
    },
  },
};

/** A Project without an open Task has nothing to wait on. */
export const NothingToWaitOn: Story = { args: { candidates: [] } };
