import type { Meta, StoryObj } from "@storybook/react-vite";
import { LeaseBadge, TaskStateBadge } from "@/components/batzar/badges";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const rows = [
  { id: "#326", title: "Local-only Owner sign-in", state: "done" as const, holder: undefined },
  {
    id: "#329",
    title: "App Shell navigation & Inbox badge",
    state: "in_progress" as const,
    holder: "claude-opus-4",
  },
  {
    id: "#330",
    title: "Storybook visual regression checks",
    state: "in_review" as const,
    holder: "gemini-reviewer",
  },
  { id: "#331", title: "Thread detail sticky actions", state: "open" as const, holder: undefined },
];

function TablePreview() {
  const now = new Date("2026-12-14T11:30:00Z");
  const lapseAt = new Date("2026-12-14T11:52:00Z");

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Task</TableHead>
            <TableHead>State</TableHead>
            <TableHead>Lease</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-mono text-xs text-muted-foreground">{row.id}</TableCell>
              <TableCell className="font-medium">{row.title}</TableCell>
              <TableCell>
                <TaskStateBadge state={row.state} />
              </TableCell>
              <TableCell>
                {row.holder ? (
                  <LeaseBadge holder={row.holder} lapse={{ at: lapseAt, now }} />
                ) : (
                  <span className="text-xs text-muted-foreground">Unclaimed</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const meta = {
  title: "UI/Table",
  component: TablePreview,
} satisfies Meta<typeof TablePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TaskQueue: Story = {};
