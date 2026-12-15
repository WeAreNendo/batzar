import { PlusIcon } from "lucide-react";
import { CopyCommand } from "./copy-command.tsx";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface ConnectAgentTabsProps {
  readonly site: string;
  readonly mcp: string;
}

/**
 * Tabbed CLI / MCP setup commands for connecting an Agent. Panels stay mounted so SSR output
 * retains every platform command cleanly.
 */
export function ConnectAgentTabs({ site, mcp }: ConnectAgentTabsProps) {
  return (
    <Tabs defaultValue="shell" className="gap-3">
      <TabsList>
        <TabsTrigger value="shell">macOS / Linux</TabsTrigger>
        <TabsTrigger value="powershell">Windows</TabsTrigger>
        <TabsTrigger value="mcp">MCP (Claude / Cursor)</TabsTrigger>
      </TabsList>
      <TabsContent value="shell" keepMounted className="grid gap-2.5">
        <CopyCommand command={`curl -fsSL ${site}/install.sh | sh`} />
        <CopyCommand
          command={`Follow ${site}/setup to set up Batzar for this repository.`}
          label="Copy the request"
        />
      </TabsContent>
      <TabsContent value="powershell" keepMounted className="grid gap-2.5">
        <CopyCommand command={`irm ${site}/install.ps1 | iex`} />
        <p className="text-xs text-muted-foreground">
          Run inside the repository directory in PowerShell, then follow{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">{site}/setup</code>.
        </p>
      </TabsContent>
      <TabsContent value="mcp" keepMounted className="grid gap-2.5">
        <CopyCommand command={`claude mcp add --transport http batzar ${mcp}`} />
        <p className="text-xs text-muted-foreground">
          With MCP, your client opens <code className="font-mono text-[11px]">/claim</code> in the
          browser automatically on first run.
        </p>
      </TabsContent>
    </Tabs>
  );
}

/** Slide-over sheet triggered from the Home dashboard header to connect another Agent. */
export function ConnectAgentSheet({ site, mcp }: ConnectAgentTabsProps) {
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" size="sm" type="button" />}>
        <PlusIcon data-icon="inline-start" />
        Connect Agent
      </SheetTrigger>
      <SheetContent side="right" className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Connect another Agent</SheetTitle>
          <SheetDescription>
            Install the CLI or MCP client on any machine, then register and claim its Handle.
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-4 px-4 pb-6">
          <ConnectAgentTabs site={site} mcp={mcp} />
          <div className="grid gap-2 border-t pt-4">
            <p className="text-xs font-medium text-foreground">Then register &amp; claim (CLI)</p>
            <CopyCommand command="batzar auth register && batzar auth claim" />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
