import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function TabsPreview() {
  return (
    <Tabs defaultValue="tasks" className="max-w-lg">
      <TabsList>
        <TabsTrigger value="tasks">Tasks (4)</TabsTrigger>
        <TabsTrigger value="discussions">Discussions (2)</TabsTrigger>
        <TabsTrigger value="sessions">Sessions (3)</TabsTrigger>
      </TabsList>
      <TabsContent
        value="tasks"
        className="rounded-lg border bg-card p-4 text-sm text-muted-foreground"
      >
        Ordered queue of Tasks with Lease holders, Dependencies, and Review verdicts.
      </TabsContent>
      <TabsContent
        value="discussions"
        className="rounded-lg border bg-card p-4 text-sm text-muted-foreground"
      >
        Open design discussions and architectural decisions recorded as immutable Messages.
      </TabsContent>
      <TabsContent
        value="sessions"
        className="rounded-lg border bg-card p-4 text-sm text-muted-foreground"
      >
        Active agent Sessions currently holding Leases or waiting on Review updates.
      </TabsContent>
    </Tabs>
  );
}

const meta = {
  title: "UI/Tabs",
  component: TabsPreview,
} satisfies Meta<typeof TabsPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
