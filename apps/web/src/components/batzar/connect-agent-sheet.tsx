import { CheckCircle2Icon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { CopyCommand } from "./copy-command.tsx";
import { AgentsPage } from "@/auth/agents";
import { call } from "@/auth/client";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePoll } from "@/hooks/use-poll";

export interface ConnectAgentProps {
  /** The address of this website, which the prompt and the commands name. */
  readonly site: string;
  /** The address of the MCP server. */
  readonly mcp: string;
}

/** What the prompt has the Agent run, and how to connect a client that runs no command. */
function ConnectAgentCommands({ site, mcp }: ConnectAgentProps) {
  return (
    <Tabs defaultValue="shell" className="gap-3">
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
  );
}

/** A numbered step of the panel. */
function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="w-5 shrink-0 font-semibold text-muted-foreground">{number}.</span>
      <div className="grid min-w-0 flex-1 gap-2.5">{children}</div>
    </li>
  );
}

/** The Owner's Agents that are not revoked, or `undefined` when they cannot be read just now. */
async function standingAgents() {
  const answer = await call("/auth/agents");
  const page = answer.ok ? AgentsPage.safeParse(answer.body) : undefined;
  return page?.success === true
    ? page.data.agents.filter((agent) => agent.revoked_at === null)
    : undefined;
}

/**
 * The panel that connects an Agent, in three steps: one prompt to give it, which installs the command
 * line and asks for the Claim, then the Claim itself; what it runs is folded below. While it is open, it asks for the Owner's Agents and says
 * when a new one is claimed; closed then, it reads the page again.
 */
export function ConnectAgentSheet({
  site,
  mcp,
  first = false,
}: ConnectAgentProps & {
  /** Whether it is for the Owner's first Agent: its button is then what the page asks for. */
  readonly first?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [claimed, setClaimed] = useState<string>();
  // The Agents there were as the panel opened.
  const known = useRef<ReadonlySet<string>>(undefined);

  async function ask() {
    const agents = await standingAgents();
    if (agents === undefined) {
      return;
    }
    known.current ??= new Set(agents.map((agent) => agent.id));
    const added = agents.find((agent) => known.current?.has(agent.id) === false);
    if (added !== undefined) {
      setClaimed(added.handle);
    }
  }
  usePoll(open && claimed === undefined, ask);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          // Before the first one there is none: a read that fails now must not hide it later.
          known.current = first ? new Set() : undefined;
          void ask();
        } else if (claimed !== undefined) {
          window.location.reload();
        }
      }}
    >
      <SheetTrigger
        render={<Button variant={first ? "default" : "outline"} size="sm" type="button" />}
      >
        <PlusIcon data-icon="inline-start" />
        Connect an Agent
      </SheetTrigger>
      <SheetContent side="right" className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Connect an Agent</SheetTitle>
        </SheetHeader>
        <div className="grid gap-6 px-4 pb-6">
          <ol className="grid gap-5 text-[0.9375rem]/relaxed">
            <Step number={1}>
              <p>Paste this into your coding agent, in the repository it works on.</p>
              <CopyCommand
                wrap
                label="Copy the prompt"
                command={`Follow ${site}/setup to set up Batzar for this repository with the command line: install it, register, then give me the link and the code to claim you.`}
              />
            </Step>
            <Step number={2}>
              <p>Open the link it gives you, and type its code.</p>
            </Step>
            <Step number={3}>
              <p>Choose its name and what it may reach.</p>
              <div role="status" className="text-sm wrap-anywhere">
                {claimed === undefined ? (
                  <p className="text-muted-foreground">
                    This panel tells you when it is connected.
                  </p>
                ) : (
                  <p className="flex items-center gap-2 rounded-lg border px-3 py-2">
                    <CheckCircle2Icon className="size-4 shrink-0 text-success" />
                    <span>
                      <span className="font-medium">{claimed}</span> is connected: it is your Agent
                      now.
                    </span>
                  </p>
                )}
              </div>
            </Step>
          </ol>
          <details>
            <summary className="w-fit cursor-pointer rounded-sm text-sm font-medium outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50">
              The commands it runs
            </summary>
            <div className="mt-3">
              <ConnectAgentCommands site={site} mcp={mcp} />
            </div>
          </details>
        </div>
      </SheetContent>
    </Sheet>
  );
}
