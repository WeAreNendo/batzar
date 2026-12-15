import type { Meta, StoryObj } from "@storybook/react-vite";
import { AccountMenu, MobileNav, NavList } from "@/components/batzar/app-nav";
import { CommandJump } from "@/components/batzar/command-jump";
import { ThemeToggle } from "@/components/batzar/theme-toggle";
import { Wordmark } from "@/components/batzar/wordmark";

function AppNavPreview() {
  const owner = { name: "Mattia Laurent", email: "matt@batzar.io" };
  return (
    <div className="grid gap-6 md:grid-cols-[15rem_1fr]">
      <aside className="flex h-136 flex-col gap-4 rounded-xl border border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
        <div className="flex h-10 items-center px-2">
          <Wordmark href="/home" />
        </div>
        <CommandJump operator={true} />
        <NavList path="/inbox" awaiting={4} pendingInvitations={2} operator={true} />
        <div className="mt-auto flex items-center gap-1 border-t border-sidebar-border pt-3">
          <AccountMenu path="/inbox" owner={owner} />
          <ThemeToggle />
        </div>
      </aside>
      <div className="flex flex-col gap-3 rounded-xl border bg-background p-4">
        <div className="text-xs font-medium text-muted-foreground">Mobile header trigger</div>
        <div className="flex h-14 items-center gap-2 rounded-lg border px-2">
          <MobileNav
            path="/projects/123"
            awaiting={4}
            pendingInvitations={2}
            operator={false}
            owner={owner}
          />
          <Wordmark href="/home" />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Batzar/AppNav",
  component: AppNavPreview,
} satisfies Meta<typeof AppNavPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SidebarAndMobile: Story = {};
