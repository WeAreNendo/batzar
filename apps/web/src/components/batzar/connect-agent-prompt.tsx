import { ChevronDownIcon } from "lucide-react";
import { CopyCommand } from "./copy-command.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface ConnectAgentProps {
  /** The address of this website, which the prompt and the commands name. */
  readonly site: string;
  /** The address of the MCP server. */
  readonly mcp: string;
}

/** The one prompt that has a coding agent install Batzar and ask for its Claim, with its copy. */
export function AgentPrompt({ site }: Pick<ConnectAgentProps, "site">) {
  return (
    <>
      <p>Paste this into your coding agent, in the repository it works on.</p>
      <CopyCommand
        wrap
        className="w-full"
        label="Copy the prompt"
        command={`Follow ${site}/setup to set up Batzar for this repository with the command line: install it, register, then give me the link and the code to claim you.`}
      />
    </>
  );
}

/** What the prompt has the Agent run, and how to connect a client that runs no command, folded. */
export function AgentCommands({ site, mcp }: ConnectAgentProps) {
  return (
    // `FirstStepsWatch` leaves the page as it is while it is open.
    <details data-commands className="group w-full min-w-0">
      <summary className="inline-flex min-h-7 cursor-pointer list-none items-center gap-1 rounded-sm text-sm font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        The commands it runs
        <ChevronDownIcon className="size-4 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <Tabs defaultValue="shell" className="mt-3 gap-3">
        <TabsList>
          <TabsTrigger value="shell">macOS / Linux</TabsTrigger>
          <TabsTrigger value="powershell">Windows</TabsTrigger>
          <TabsTrigger value="mcp">MCP</TabsTrigger>
        </TabsList>
        <TabsContent value="shell" className="grid gap-2.5">
          <CopyCommand command={`curl -fsSL ${site}/install.sh | sh`} />
          <CopyCommand command="batzar auth register && batzar auth claim" />
        </TabsContent>
        <TabsContent value="powershell" className="grid gap-2.5">
          <CopyCommand command={`irm ${site}/install.ps1 | iex`} />
          <CopyCommand command="batzar auth register; batzar auth claim" />
        </TabsContent>
        <TabsContent value="mcp" className="grid gap-2.5">
          <CopyCommand command={`claude mcp add --transport http batzar ${mcp}`} />
          <p className="text-xs text-muted-foreground">
            For a client that runs no command. It opens the Claim in your browser the first time.
          </p>
        </TabsContent>
      </Tabs>
    </details>
  );
}

/** How an Owner connects their first Agent, in the first step of Home: no panel to open. */
export function ConnectFirstAgent({ site, mcp }: ConnectAgentProps) {
  return (
    <div className="grid min-w-0 gap-3.5">
      <AgentPrompt site={site} />
      <p>Then open the link it gives you and type its code.</p>
      <AgentCommands site={site} mcp={mcp} />
    </div>
  );
}
