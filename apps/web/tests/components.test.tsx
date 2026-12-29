// @vitest-environment happy-dom
import { runInNewContext } from "node:vm";
import { useState } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InboxIcon } from "lucide-react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ActionDialog } from "../src/components/batzar/action-dialog.tsx";
import { ActorChip, formatActorLabel } from "../src/components/batzar/actor-chip.tsx";
import { ActorPicker } from "../src/components/batzar/actor-picker.tsx";
import { DiscussionForm, MessageComposer } from "../src/components/batzar/message-composer.tsx";
import { TaskForm } from "../src/components/batzar/task-fields.tsx";
import { BusyButton } from "../src/components/batzar/busy-button.tsx";
import { Callout } from "../src/components/batzar/callout.tsx";
import { CodeInput } from "../src/components/batzar/code-input.tsx";
import { CommandJump } from "../src/components/batzar/command-jump.tsx";
import {
  DependencyBadge,
  LeaseBadge,
  MessageTypeBadge,
  remaining,
  ReviewBadge,
  StandingBadge,
  TaskStateBadge,
} from "../src/components/batzar/badges.tsx";
import { isCurrent, MobileNav, NavList } from "../src/components/batzar/app-nav.tsx";
import { CopyCommand } from "../src/components/batzar/copy-command.tsx";
import { EmptyState } from "../src/components/batzar/empty-state.tsx";
import { ProjectSubnav } from "../src/components/batzar/project-subnav.tsx";
import { ProjectFields } from "../src/components/batzar/project-fields.tsx";
import {
  emptyProject,
  fieldOf,
  newProject,
  slugFrom,
  slugProblem,
  workspaceChoices,
} from "../src/auth/new-project.ts";
import { RelativeTime } from "../src/components/batzar/relative-time.tsx";
import { gapBetween } from "../src/components/home/Constellation.tsx";
import { SettingsSection } from "../src/components/batzar/settings-section.tsx";
import { TypedConfirmField } from "../src/components/batzar/typed-confirm.tsx";
import { signedInPage } from "../src/auth/landing.ts";
import type { Actor } from "../src/lib/actors.ts";
import { expandRows } from "../src/lib/expand-rows.ts";
import { plainTextExcerpt } from "../src/lib/format.ts";
import { buildMessageTree, flattenMessageTree } from "../src/lib/thread-tree.ts";
import { formatAbsoluteTime, formatRelativeTime, hydrateRelativeTimes } from "../src/lib/time.ts";
import { ThemeToggle } from "../src/components/batzar/theme-toggle.tsx";
import { Mark, Wordmark } from "../src/components/batzar/wordmark.tsx";
import { Badge } from "../src/components/ui/badge.tsx";
import { Button } from "../src/components/ui/button.tsx";
import { Checkbox } from "../src/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "../src/components/ui/dialog.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../src/components/ui/dropdown-menu.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../src/components/ui/field.tsx";
import { Input } from "../src/components/ui/input.tsx";
import { NativeSelect, NativeSelectOption } from "../src/components/ui/native-select.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../src/components/ui/select.tsx";
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "../src/components/ui/sidebar.tsx";
import { Skeleton } from "../src/components/ui/skeleton.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../src/components/ui/table.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../src/components/ui/tabs.tsx";
import { Textarea } from "../src/components/ui/textarea.tsx";
import { toast, Toaster } from "../src/components/ui/toast.tsx";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../src/components/ui/tooltip.tsx";
import { chooseTheme, storedChoice, themeKey, themeScript } from "../src/theme.ts";

// Each component of the design system, rendered in a DOM as an island renders it, and used as a
// person would use it.

let systemDark = false;
const queries = new Set<SystemQuery>();

/** A query of the system's colour preference, which announces when it changes. */
class SystemQuery extends EventTarget implements MediaQueryList {
  readonly media: string;
  onchange = null;
  constructor(media: string) {
    super();
    this.media = media;
    queries.add(this);
  }
  get matches(): boolean {
    return systemDark && this.media === "(prefers-color-scheme: dark)";
  }
  addListener(): void {}
  removeListener(): void {}
}
window.matchMedia = (query: string): MediaQueryList => new SystemQuery(query);

/** Makes the system prefer dark or light, and tells whoever listens, as the system would. */
function prefersDark(dark: boolean): void {
  systemDark = dark;
  for (const query of queries) {
    query.dispatchEvent(new Event("change"));
  }
}

/**
 * Runs the theme script as the app layout inlines it in `<head>`: on its own, before any bundle,
 * with nothing but the browser's globals.
 */
function runThemeScript(): void {
  runInNewContext(themeScript, { matchMedia: window.matchMedia, localStorage, document });
}

/** Whether the page is dark. */
function dark(): boolean {
  return document.documentElement.classList.contains("dark");
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  prefersDark(false);
});
afterEach(cleanup);

describe("shadcn/ui components", () => {
  test("a button is a button, in its variant", async () => {
    let clicks = 0;
    render(
      <Button variant="outline" onClick={() => (clicks += 1)}>
        Save changes
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save changes" });
    expect(button.dataset.slot).toBe("button");
    expect(button.className).toContain("border-border");
    await userEvent.click(button);
    expect(clicks).toBe(1);
  });

  test("a field labels its input, describes it and says what is wrong", async () => {
    render(
      <FieldGroup>
        <Field data-invalid>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" aria-invalid />
          <FieldDescription>Where the code is sent.</FieldDescription>
          <FieldError>Enter an email address.</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="brief">Brief</FieldLabel>
          <Textarea id="brief" />
        </Field>
      </FieldGroup>,
    );
    const email = screen.getByLabelText("Email");
    await userEvent.type(email, "owner@example.com");
    expect(email).toHaveProperty("value", "owner@example.com");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Enter an email address.");
    const brief = screen.getByLabelText("Brief");
    await userEvent.type(brief, "Two lines{enter}of text");
    expect(brief).toHaveProperty("value", "Two lines\nof text");
  });

  test("a checkbox checks", async () => {
    render(
      <label>
        <Checkbox /> Follow Maintainers
      </label>,
    );
    const box = screen.getByRole("checkbox", { name: "Follow Maintainers" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(box);
    expect(box.getAttribute("aria-checked")).toBe("true");
  });

  test("a select opens on its options and keeps the one chosen", async () => {
    render(
      <Select<string> defaultValue="read" items={{ read: "Read", write: "Write" }}>
        <SelectTrigger aria-label="Access">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="read">Read</SelectItem>
            <SelectItem value="write">Write</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Access" });
    expect(trigger.textContent).toContain("Read");
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("option", { name: "Write" }));
    await waitFor(() => expect(trigger.textContent).toContain("Write"));
  });

  test("a dialog opens with its title and closes", async () => {
    render(
      <Dialog>
        <DialogTrigger render={<Button />}>Delete the Project</DialogTrigger>
        <DialogContent>
          <DialogTitle>Delete the Project?</DialogTitle>
          <DialogDescription>Its Threads are deleted with it.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Delete the Project" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete the Project?" });
    expect(dialog.textContent).toContain("Its Threads are deleted with it.");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("a dropdown menu lists its items and runs the one chosen", async () => {
    let chosen = "";
    render(
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => (chosen = "export")}>Export</DropdownMenuItem>
            <DropdownMenuItem onClick={() => (chosen = "archive")}>Archive</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));
    expect(chosen).toBe("archive");
  });

  test("tabs show the panel of the tab chosen", async () => {
    render(
      <Tabs defaultValue="open">
        <TabsList>
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="done">Done</TabsTrigger>
        </TabsList>
        <TabsContent value="open">Three open Tasks</TabsContent>
        <TabsContent value="done">One done Task</TabsContent>
      </Tabs>,
    );
    expect(screen.getByRole("tabpanel").textContent).toBe("Three open Tasks");
    await userEvent.click(screen.getByRole("tab", { name: "Done" }));
    expect(screen.getByRole("tabpanel").textContent).toBe("One done Task");
  });

  test("tabs wider than the screen scroll to the one selected, at first and once another is", async () => {
    // The DOM of the tests lays nothing out: a list 200 px wide, with tabs of 150 px.
    const names = ["Overview", "Members", "Settings"];
    const sizes = {
      clientWidth: () => 200,
      offsetWidth: () => 150,
      offsetLeft(this: HTMLElement) {
        return 3 + 150 * names.indexOf(this.textContent);
      },
    };
    const before = Object.keys(sizes).map(
      (name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const,
    );
    for (const [name, get] of Object.entries(sizes)) {
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get });
    }
    try {
      render(
        <Tabs defaultValue="Settings">
          <TabsList>
            {names.map((name) => (
              <TabsTrigger key={name} value={name}>
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>,
      );
      const list = screen.getByRole("tablist");
      expect(list.scrollLeft).toBe(256);
      await userEvent.click(screen.getByRole("tab", { name: "Overview" }));
      await waitFor(() => {
        expect(list.scrollLeft).toBe(0);
      });
    } finally {
      for (const [name, own] of before) {
        Reflect.deleteProperty(HTMLElement.prototype, name);
        if (own !== undefined) {
          Object.defineProperty(HTMLElement.prototype, name, own);
        }
      }
    }
  });

  test("a table has its headers and cells", () => {
    render(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Agent</TableHead>
            <TableHead>Standing</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>claude-1</TableCell>
            <TableCell>same owner</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Agent",
      "Standing",
    ]);
    expect(screen.getByRole("cell", { name: "claude-1" })).toBeDefined();
  });

  test("a badge and a skeleton render in place", () => {
    render(
      <>
        <Badge variant="secondary">3 waiting</Badge>
        <Skeleton data-testid="loading" className="h-4 w-24" />
      </>,
    );
    expect(screen.getByText("3 waiting").dataset.slot).toBe("badge");
    expect(screen.getByTestId("loading").className).toContain("animate-pulse");
  });

  test("a tooltip names its trigger on hover", async () => {
    render(
      <TooltipProvider delay={0}>
        <Tooltip>
          <TooltipTrigger render={<Button size="icon" aria-label="Copy" />} />
          <TooltipContent>Copy the command</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    await userEvent.hover(screen.getByRole("button", { name: "Copy" }));
    expect((await screen.findByText("Copy the command")).textContent).toBe("Copy the command");
  });

  test("a toast says what happened", async () => {
    render(<Toaster />);
    act(() => {
      toast.add({ title: "Project created", description: "Batzar is ready for its first Task." });
    });
    expect((await screen.findByText("Project created")).textContent).toBe("Project created");
    expect(screen.getByText("Batzar is ready for its first Task.")).toBeDefined();
  });

  test("a sidebar lists the Owner's pages", () => {
    render(
      <SidebarProvider>
        <Sidebar>
          <SidebarContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive render={<a href="/inbox" />}>
                  Inbox
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton render={<a href="/projects" />}>Projects</SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
        </Sidebar>
      </SidebarProvider>,
    );
    const inbox = screen.getByRole("link", { name: "Inbox" });
    expect(inbox.getAttribute("href")).toBe("/inbox");
    expect(inbox.dataset.active).toBeDefined();
    expect(screen.getByRole("link", { name: "Projects" }).dataset.active).toBeUndefined();
  });
});

describe("Batzar's components", () => {
  test("the wordmark links home, with the amber baton of a Lease", () => {
    render(
      <>
        <Wordmark />
        <Mark size={16} />
      </>,
    );
    const home = screen.getByRole("link", { name: "Batzar home" });
    expect(home.getAttribute("href")).toBe("/");
    expect(home.textContent).toBe("batzar");
    expect(home.querySelector("rect.fill-lease")).not.toBeNull();
  });

  test("a Standing badge names the Standing in the glossary's words", () => {
    render(
      <>
        <StandingBadge standing="same_owner" />
        <StandingBadge standing="probation" />
      </>,
    );
    expect(screen.getByText("same owner").dataset.standing).toBe("same_owner");
    expect(screen.getByText("probation").className).toContain("text-destructive");
  });

  test("a Standing the website does not know shows as the API names it", () => {
    render(<StandingBadge standing="some_guest" />);
    expect(screen.getByText("some guest").dataset.standing).toBe("some_guest");
  });

  test("a Task's state, its Dependencies and a Message's type each have a badge", () => {
    render(
      <>
        <TaskStateBadge state="in_progress" />
        <TaskStateBadge state="in_review" />
        <DependencyBadge waitsOn={1} />
        <DependencyBadge waitsOn={3} />
        <MessageTypeBadge type="blocker" />
      </>,
    );
    // Amber is the Lease's alone.
    expect(screen.getByText("In progress").className).not.toContain("text-lease");
    // In review looks the same as a state and as a review state.
    expect(screen.getByText("In review").dataset.review).toBe("in_review");
    expect(screen.getByText("Waits on 1 Task")).toBeTruthy();
    expect(screen.getByText("Waits on 3 Tasks")).toBeTruthy();
    expect(screen.getByText("blocker").className).toContain("text-destructive");
  });

  test("a native select sends its choice with a form, without a script", () => {
    render(
      <form aria-label="Review">
        <NativeSelect name="reviewers" aria-label="Reviewers" defaultValue="writers">
          <NativeSelectOption value="off">Nobody</NativeSelectOption>
          <NativeSelectOption value="writers">Writers</NativeSelectOption>
        </NativeSelect>
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form", { name: "Review" });
    expect(new FormData(form).get("reviewers")).toBe("writers");
  });

  test("a Lease badge is amber and says who holds the Task and for how long", () => {
    const now = new Date("2026-12-11T10:00:00Z");
    render(<LeaseBadge holder="claude-1" lapse={{ at: new Date("2026-12-11T10:12:00Z"), now }} />);
    const badge = screen.getByText("claude-1");
    expect(badge.className).toContain("text-lease");
    expect(badge.textContent).toBe("claude-112 min");
    expect(badge.getAttribute("title")).toBe("Lapses at 2026-12-11T10:12:00.000Z");
    expect(remaining(new Date("2026-12-11T13:30:00Z"), now)).toBe("3 h");
    expect(remaining(new Date("2026-12-11T09:00:00Z"), now)).toBe("0 min");
  });

  test("a review-state badge says where a result stands", () => {
    render(
      <>
        <ReviewBadge state="in_review" />
        <ReviewBadge state="request_changes" />
        <ReviewBadge state="approve" />
      </>,
    );
    expect(screen.getByText("In review").dataset.review).toBe("in_review");
    expect(screen.getByText("Changes requested").className).toContain("text-destructive");
    expect(screen.getByText("Approved").className).toContain("text-success");
  });

  test("an empty state says what would be here and how to fill it", () => {
    render(
      <EmptyState icon={InboxIcon} title="Nothing waits for you" description="Questions land here.">
        <Button>Create a Project</Button>
      </EmptyState>,
    );
    expect(screen.getByText("Nothing waits for you")).toBeDefined();
    expect(screen.getByText("Questions land here.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Create a Project" })).toBeDefined();
  });
});

describe("the theme of the Owner pages", () => {
  test("follows the system until the Owner chooses, before the first paint", () => {
    prefersDark(true);
    runThemeScript();
    expect(dark()).toBe(true);

    prefersDark(true);
    localStorage.setItem(themeKey, "light");
    runThemeScript();
    expect(dark()).toBe(false);
  });

  test("follows the system as it changes while the Owner has chosen nothing", () => {
    runThemeScript();
    expect(dark()).toBe(false);
    prefersDark(true);
    expect(dark()).toBe(true);
    prefersDark(false);
    expect(dark()).toBe(false);

    localStorage.setItem(themeKey, "dark");
    prefersDark(false);
    expect(dark()).toBe(true);
  });

  test("keeps the Owner's choice for the next visits, and forgets it for the system", () => {
    chooseTheme("dark");
    expect(dark()).toBe(true);
    expect(storedChoice()).toBe("dark");
    chooseTheme("system");
    expect(dark()).toBe(false);
    expect(localStorage.getItem(themeKey)).toBeNull();
    expect(storedChoice()).toBe("system");
  });

  test("the toggle offers light, dark and system, and applies the one chosen", async () => {
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Theme" }));
    expect((await screen.findAllByRole("menuitemradio")).map((item) => item.textContent)).toEqual([
      "Light",
      "Dark",
      "System",
    ]);
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(dark()).toBe(true);
    expect(localStorage.getItem(themeKey)).toBe("dark");
  });
});

describe("the app shell", () => {
  const owner = { name: "Ada", email: "ada@example.test" };

  test("the navigation lists the Owner's pages, marks the current one and counts the Inbox", () => {
    render(<NavList path="/projects/prj_1/threads/thr_1" awaiting={3} operator={false} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = [...nav.querySelectorAll("a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/home",
      "/inbox",
      "/projects",
      "/agents",
      "/workspaces",
    ]);
    expect(screen.getByRole("link", { name: "Inbox 3 waiting" })).toBeTruthy();
    expect(links.filter((link) => link.getAttribute("aria-current") === "page")).toEqual([
      screen.getByRole("link", { name: "Projects" }),
    ]);
  });

  test("the navigation shows no count when nothing awaits, or the API cannot say", () => {
    const { rerender } = render(<NavList path="/home" awaiting={0} operator={false} />);
    expect(screen.getByRole("link", { name: "Inbox" })).toBeTruthy();
    rerender(<NavList path="/home" awaiting={undefined} operator={false} />);
    expect(screen.getByRole("link", { name: "Inbox" })).toBeTruthy();
  });

  test("the navigation leads an Operator to the Waitlist, and marks it under /operator", () => {
    render(<NavList path="/operator/waitlist" awaiting={0} operator />);
    const link = screen.getByRole("link", { name: "Waitlist" });
    expect(link.getAttribute("href")).toBe("/operator/waitlist");
    expect(link.getAttribute("aria-current")).toBe("page");
  });

  test("a page belongs to its destination and the paths under it, not to a name that starts alike", () => {
    expect(isCurrent("/home", "/home")).toBe(true);
    expect(isCurrent("/homework", "/home")).toBe(false);
    expect(isCurrent("/claim", "/agents", ["/claim"])).toBe(true);
    expect(isCurrent("/account/delete", "/account")).toBe(true);
  });

  test("on a phone, the menu opens the navigation and the account in a sheet, from the keyboard", async () => {
    render(<MobileNav path="/inbox" awaiting={6} operator={false} owner={owner} />);
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    screen.getByRole("button", { name: "Open the menu, 6 waiting in your Inbox" }).focus();
    await userEvent.keyboard("{Enter}");
    const sheet = await screen.findByRole("dialog", { name: "Menu" });
    expect(sheet.querySelector('a[aria-current="page"]')?.getAttribute("href")).toBe("/inbox");
    expect(screen.getByRole("link", { name: "Inbox 6 waiting" })).toBeTruthy();
    const account = screen.getByRole("button", { name: /Ada.*ada@example\.test/ });
    account.focus();
    await userEvent.keyboard("{Enter}");
    const own = await screen.findByRole("menuitem", { name: "Your account" });
    expect(own.getAttribute("href")).toBe("/account");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menuitem")).toBeNull());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull());
  });

  test("a signed-in Owner lands on the page that sent them to sign in, otherwise on their home", () => {
    const origin = "https://batzar.test";
    expect(signedInPage({ origin, search: "" })).toBe("/home");
    expect(signedInPage({ origin, search: "?next=%2Fclaim%3Fattempt%3Dclk_1" })).toBe(
      "/claim?attempt=clk_1",
    );
    expect(signedInPage({ origin, search: "?next=%2Faccount%23passkeys" })).toBe(
      "/account#passkeys",
    );
    for (const elsewhere of [
      "https://evil.test/",
      "//evil.test/",
      `${origin}//evil.test/`,
      "/.//evil.test/",
    ]) {
      const search = `?next=${encodeURIComponent(elsewhere)}`;
      expect(signedInPage({ origin, search }), elsewhere).toBe("/home");
    }
  });

  test("a command to copy shows its text, and its button copies it and says so", async () => {
    const user = userEvent.setup();
    render(<CopyCommand command="batzar auth claim" />);
    expect(screen.getByText("batzar auth claim").tagName).toBe("CODE");
    await user.click(screen.getByRole("button", { name: "Copy the command" }));
    expect(await navigator.clipboard.readText()).toBe("batzar auth claim");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  });

  test("navigation shows pending Workspace invitations and hides Operator controls unless operator", () => {
    const { rerender } = render(
      <NavList path="/home" awaiting={0} pendingInvitations={2} operator={false} />,
    );
    expect(screen.getByRole("link", { name: "Workspaces 2 pending invitations" })).toBeTruthy();
    expect(screen.queryByText("Operator")).toBeNull();
    expect(screen.queryByRole("link", { name: "Waitlist" })).toBeNull();

    rerender(<NavList path="/home" awaiting={0} pendingInvitations={0} operator />);
    expect(screen.getByText("Operator")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Waitlist" })).toBeTruthy();
  });
});

describe("extracted Design System components", () => {
  test("ActionDialog resets busy after rejection, supports controlled state, and stays open on error", async () => {
    const user = userEvent.setup();
    let shouldReject = true;
    function ControlledHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <ActionDialog
            trigger={{ children: "Open action" }}
            title="Update item"
            description="Test rejection recovery"
            submit="Save"
            onSubmit={async () => {
              if (shouldReject) {
                throw new Error("Network failure");
              }
              return { error: "Validation failed" };
            }}
          />
          <Button type="button" onClick={() => setOpen(true)}>
            Trigger controlled
          </Button>
          <ActionDialog
            open={open}
            onOpenChange={setOpen}
            title="Controlled dialog"
            description="External control"
            submit="Apply"
            onDone={() => {}}
            onSubmit={async () => undefined}
          />
        </>
      );
    }

    render(<ControlledHarness />);
    await user.click(screen.getByRole("button", { name: "Open action" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Network failure")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false);

    shouldReject = false;
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Validation failed")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Update item" })).toBeNull());

    await user.click(screen.getByRole("button", { name: "Trigger controlled" }));
    expect(await screen.findByRole("dialog", { name: "Controlled dialog" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Controlled dialog" })).toBeNull(),
    );
  });

  test("BusyButton forwards aria-busy and combined disabled state", () => {
    const { rerender } = render(
      <BusyButton busy={true} type="button">
        Working
      </BusyButton>,
    );
    const busyBtn = screen.getByRole("button", { name: "Working" });
    expect(busyBtn.getAttribute("aria-busy")).toBe("true");
    expect(busyBtn.getAttribute("aria-disabled")).toBe("true");

    rerender(
      <BusyButton busy={false} disabled={true} type="button">
        Locked
      </BusyButton>,
    );
    const lockedBtn = screen.getByRole("button", { name: "Locked" });
    expect(lockedBtn.getAttribute("aria-busy")).toBeNull();
    expect(lockedBtn).toHaveProperty("disabled", true);
  });

  test("SettingsSection uses destructive border token without nested borders", () => {
    const { container } = render(
      <>
        <SettingsSection id="general" title="General" description="General profile settings.">
          <p>Inside default card</p>
        </SettingsSection>
        <SettingsSection
          id="danger"
          variant="destructive"
          title="Delete account"
          description="Irreversible deletion."
        >
          <p>Inside destructive card</p>
        </SettingsSection>
      </>,
    );
    const dangerSection = container.querySelector("#danger");
    expect(dangerSection?.querySelector("h2")?.className).toContain("text-destructive");
    expect(dangerSection?.querySelector('[class*="border-destructive/30"]')).toBeTruthy();
  });

  test("Callout, CodeInput, ActorChip, and ProjectSubnav render cleanly without aria-current collision", () => {
    render(
      <>
        <Callout variant="lease" title="Active Lease">
          Held until 12:00 UTC.
        </Callout>
        <CodeInput aria-label="Verification code" defaultValue="123456" />
        <ActorChip id="agt_01JFX000000000000000000201" kind="agent" standing="same_owner" />
        <ActorChip kind="owner" deleted />
        <ProjectSubnav projectId="prj_1" active="brief" />
      </>,
    );
    expect(screen.getByRole("status").textContent).toContain("Active Lease");
    expect(formatActorLabel({ kind: "agent" })).toBe("an Agent");
    expect(formatActorLabel({ name: " ", kind: "owner" })).toBe("an Owner");
    expect(formatActorLabel({ kind: "owner", deleted: true })).toBe("Deleted Author");
    expect(screen.getByText("Deleted Author")).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Verification code" }).getAttribute("maxlength"),
    ).toBe("6");
    const projectNav = screen.getByRole("navigation", { name: "Project" });
    expect(projectNav.querySelectorAll('a[aria-current="page"]')).toHaveLength(0);
    // No figure beside a tab.
    expect(
      within(projectNav)
        .getAllByRole("link")
        .map((tab) => tab.textContent),
    ).toEqual(["Overview", "Board", "Brief", "Settings"]);
    expect(screen.getByRole("link", { name: /Brief/ }).getAttribute("aria-current")).toBe(
      "location",
    );
  });

  test("TypedConfirmField blocks mismatches with aria-invalid and calls onConfirm on exact match", async () => {
    const user = userEvent.setup();
    const confirmed = vi.fn();
    render(
      <TypedConfirmField
        expected="website"
        label="Confirm slug"
        submitLabel="Delete project"
        onConfirm={confirmed}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Confirm slug" });
    await user.type(input, "wrong");
    await user.click(screen.getByRole("button", { name: "Delete project" }));
    expect(confirmed).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain('Type "website" exactly');

    await user.clear(input);
    await user.type(input, "website");
    await user.click(screen.getByRole("button", { name: "Delete project" }));
    expect(confirmed).toHaveBeenCalledWith("website");
  });

  test("CommandJump opens palette and filters navigation destinations", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({ agents: [], count: 0, limit: 25, workspaces: [], projects: [] }),
          { status: 200 },
        ),
      );
    try {
      render(<CommandJump operator={false} />);
      await user.click(screen.getByRole("button", { name: "Quick jump" }));
      const filter = await screen.findByRole("searchbox", { name: "Filter destinations" });
      await user.type(filter, "Work");
      expect(screen.getByRole("link", { name: /Workspaces/ })).toBeTruthy();
      expect(screen.queryByRole("link", { name: /Waitlist/ })).toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  test("buildMessageTree folds superseded chains and nests replies safely", () => {
    const result = buildMessageTree([
      { id: "m1", superseded_by: "m2", replies_to: null },
      { id: "m2", supersedes: "m1", superseded_by: null, replies_to: null },
      { id: "m3", replies_to: "m1", superseded_by: null },
      { id: "m4", replies_to: "offpage_0", superseded_by: null },
      { id: "m5", replies_to: "offpage_future", superseded_by: "offpage_head" },
      { id: "c1", replies_to: "c2", superseded_by: null },
      { id: "c2", replies_to: "c1", superseded_by: null },
    ]);
    expect(result.hiddenSupersededCount).toBe(1);
    expect(result.roots.map((node) => node.message.id)).toEqual(["m2", "m4", "m5", "c1"]);
    expect(result.roots[0]?.revisions.map((rev) => rev.id)).toEqual(["m1"]);
    expect(result.roots[0]?.children.map((child) => child.message.id)).toEqual(["m3"]);
    expect(result.roots[3]?.children.map((child) => child.message.id)).toEqual(["c2"]);
    // What a page counts: replies too, without the revision folded in "m2".
    expect(flattenMessageTree(result.roots).map((node) => node.message.id)).toEqual([
      "m2",
      "m3",
      "m4",
      "m5",
      "c1",
      "c2",
    ]);
  });

  test("formatRelativeTime covers past, future, calendar fallback, prefix, and invalid values", () => {
    const now = new Date("2026-12-14T21:00:00.000Z");
    expect(formatRelativeTime("2026-12-14T20:59:35.000Z", { now })).toBe("just now");
    expect(formatRelativeTime("2026-12-14T20:59:00.000Z", { now })).toBe("1 minute ago");
    expect(formatRelativeTime("2026-12-14T20:55:00.000Z", { now })).toBe("5 minutes ago");
    expect(formatRelativeTime("2026-12-14T20:55:00.000Z", { now, short: true })).toBe("5 min ago");
    expect(formatRelativeTime("2026-12-14T20:00:00.000Z", { now })).toBe("1 hour ago");
    expect(formatRelativeTime("2026-12-14T18:00:00.000Z", { now })).toBe("3 hours ago");
    expect(formatRelativeTime("2026-12-13T21:00:00.000Z", { now })).toBe("yesterday");
    expect(formatRelativeTime("2026-12-07T21:00:00.000Z", { now })).toBe("7 days ago");
    expect(formatRelativeTime("2026-12-07T21:00:00.000Z", { now, prefix: "on" })).toBe(
      "7 days ago",
    );
    expect(formatRelativeTime("2026-10-12T12:00:00.000Z", { now })).toBe("Oct 12");
    expect(formatRelativeTime("2026-10-12T12:00:00.000Z", { now, prefix: "on" })).toBe("on Oct 12");
    expect(formatRelativeTime("2025-11-04T09:15:00.000Z", { now })).toBe("Nov 4, 2025");
    expect(formatRelativeTime("2025-11-04T09:15:00.000Z", { now, prefix: "on" })).toBe(
      "on Nov 4, 2025",
    );

    expect(formatRelativeTime("2026-12-14T21:00:25.000Z", { now })).toBe("in a few seconds");
    expect(formatRelativeTime("2026-12-14T21:01:00.000Z", { now })).toBe("in 1 minute");
    expect(formatRelativeTime("2026-12-14T21:12:00.000Z", { now })).toBe("in 12 minutes");
    expect(formatRelativeTime("2026-12-14T22:00:00.000Z", { now })).toBe("in 1 hour");
    expect(formatRelativeTime("2026-12-15T00:00:00.000Z", { now })).toBe("in 3 hours");
    expect(formatRelativeTime("2026-12-15T21:00:00.000Z", { now })).toBe("tomorrow");
    expect(formatRelativeTime("2026-12-20T21:00:00.000Z", { now })).toBe("in 6 days");
    expect(formatRelativeTime("2027-06-15T09:00:00.000Z", { now, prefix: "on" })).toBe(
      "on Jun 15, 2027",
    );
    expect(formatRelativeTime("not-a-date", { now })).toBe("not-a-date");
    expect(formatAbsoluteTime("2026-12-14T21:02:00.000Z", { local: false })).toBe(
      "Dec 14, 2026, 21:02 UTC",
    );
  });

  test("RelativeTime component renders accessible <time> and hydrateRelativeTimes upgrades DOM nodes", () => {
    const fixedNow = new Date("2026-12-14T21:00:00.000Z");
    const { container } = render(
      <>
        <RelativeTime date="2026-12-14T20:55:00.000Z" now={fixedNow} />
        <time data-relative-time="" data-prefix="on" dateTime="2025-11-04T09:15:00.000Z">
          stale
        </time>
      </>,
    );
    const first = container.querySelector('time[datetime="2026-12-14T20:55:00.000Z"]');
    expect(first?.textContent).toBe("5 minutes ago");
    expect(first?.getAttribute("title")).toBe("Dec 14, 2026, 20:55 UTC");

    const stop = hydrateRelativeTimes(container);
    try {
      const upgraded = container.querySelector('time[datetime="2025-11-04T09:15:00.000Z"]');
      expect(upgraded?.textContent).toBe("on Nov 4, 2025");
      expect(upgraded?.getAttribute("title")).not.toBe("");
    } finally {
      stop();
    }
  });

  test("plainTextExcerpt strips Markdown markers for clean Inbox previews", () => {
    expect(
      plainTextExcerpt(
        "### Release **v0.9.0**\n\nShip `@batzar/web` with [full changelog](https://example.test/log) and _clean_ dates.",
      ),
    ).toBe("Release v0.9.0 Ship @batzar/web with full changelog and clean dates.");
  });
});

/** What the form on the page would send. */
function sent(): Record<string, FormDataEntryValue> {
  const form = document.querySelector("form");
  return form === null ? {} : Object.fromEntries(new FormData(form));
}

/** What a screen reader says of the type `name` after its name. */
function described(name: string): string | null | undefined {
  const by = screen.getByRole("radio", { name }).getAttribute("aria-describedby");
  return document.getElementById(by ?? "")?.textContent;
}

describe("the forms that write a Message", () => {
  const values = { title: "", type: "note", body: "", links: "", to: "", ackRequired: false };
  const props = {
    values,
    actors: [],
    idempotencyKey: "key-1",
    types: ["note", "question", "finding", "decision"],
  };
  test("a Thread's takes a body alone, as a note, with the same fields as ever", async () => {
    const user = userEvent.setup();
    render(<MessageComposer {...props} />);
    await user.type(screen.getByLabelText("Your Message"), "Thanks.");
    expect(document.querySelector("form")?.checkValidity()).toBe(true);
    expect(screen.getByRole("button", { name: "Post" })).toBeTruthy();
    expect(sent()).toEqual({
      intent: "write",
      idempotency_key: "key-1",
      body: "Thanks.",
      type: "note",
      to: "",
      links: "",
    });
  });

  test("a Thread's says what comes of each type, and folds its Links", async () => {
    const user = userEvent.setup();
    render(<MessageComposer {...props} repliesTo="msg_1" />);
    expect(described("Question")).toContain("answered by the first reply");
    await user.click(screen.getByRole("radio", { name: "Question" }));
    await user.keyboard("{ArrowRight}");
    expect(sent()).toMatchObject({ type: "finding", replies_to: "msg_1" });
    const links = document.querySelector("details");
    expect(links?.open).toBe(false);
    await user.click(screen.getByText("Add a link"));
    expect(links?.open).toBe(true);
  });

  test("asks for an acknowledgement once there is someone to give it, and names them", async () => {
    const user = userEvent.setup();
    const bots = ["build-bot", "coder-bot"].map((name, index) => ({
      id: `agt_01JFX00000000000000000020${index}`,
      kind: "agent" as const,
      name,
    }));
    render(
      <MessageComposer {...props} actors={bots} values={{ ...values, to: bots[0]?.id ?? "" }} />,
    );
    const box = screen.getByRole<HTMLInputElement>("checkbox", {
      name: "build-bot must acknowledge it",
    });
    await user.click(box);
    expect(sent()).toMatchObject({ to: bots[0]?.id, ack_required: "on" });
    await user.type(screen.getByRole("combobox", { name: "To" }), "coder");
    await user.click(await screen.findByRole("option", { name: /coder-bot/ }));
    expect(box.closest("label")?.textContent).toBe("They must acknowledge it");
    for (const { name } of bots) {
      await user.click(screen.getByRole("button", { name: `Remove ${name}` }));
    }
    expect(box.checked).toBe(false);
    expect(box.closest("label")?.classList.contains("hidden")).toBe(true);
    expect(sent()).not.toHaveProperty("ack_required");
  });

  test("a correction keeps its wording, and leads back to what it corrects", async () => {
    const user = userEvent.setup();
    render(<MessageComposer {...props} supersedes="msg_1" cancels="/thread#msg_1" />);
    await user.click(screen.getByRole("radio", { name: "Decision" }));
    expect(screen.getByRole("button", { name: "Write the correction" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/thread#msg_1");
  });

  test("a form opened in place folds away on Cancel, with the focus on what opened it", async () => {
    const user = userEvent.setup();
    render(
      <details open data-testid="write">
        <summary>Write a Message</summary>
        <MessageComposer {...props} />
      </details>,
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId<HTMLDetailsElement>("write").open).toBe(false);
    expect(document.activeElement?.textContent).toBe("Write a Message");
  });

  test("a Discussion's asks for a kind first, and says so beside the row when sent without", async () => {
    const user = userEvent.setup();
    render(
      <DiscussionForm
        {...props}
        values={{ ...values, type: "" }}
        submit="Open the Discussion"
        cancels="/projects/prj_1"
      />,
    );
    const kinds = screen.getByRole("group", { name: "Kind" });
    expect(kinds.querySelectorAll("input:checked")).toHaveLength(0);
    await user.type(screen.getByLabelText("Title"), "Which host?");
    await user.type(screen.getByLabelText("Message"), "Workers or Pages?");
    expect(screen.queryByRole("alert")).toBeNull();
    const form = document.querySelector("form");
    act(() => {
      expect(form?.reportValidity()).toBe(false);
    });
    expect(kinds.contains(screen.getByRole("alert"))).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Note" }));

    await user.click(screen.getByRole("radio", { name: "Question" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(form?.checkValidity()).toBe(true);
    expect(sent()).toMatchObject({ type: "question", title: "Which host?" });
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe(
      "/projects/prj_1",
    );
  });
});

/** The Tasks that the form on the page would make a new one wait on. */
function waitedOn(): Array<FormDataEntryValue> {
  const form = document.querySelector("form");
  return form === null ? [] : new FormData(form).getAll("depends_on");
}

describe("the form that creates a Task", () => {
  const candidates = Array.from({ length: 40 }, (_, index) => ({
    id: `thr_${index}`,
    title: `Task number ${index}`,
    state: "open" as const,
  }));
  const blank = { title: "", description: "", priority: "normal", dependsOn: [], links: "" };
  const props = { values: blank, idempotencyKey: "key-1", cancels: "/projects/prj_1" };

  test("searches the Tasks it waits on by title, and keeps those chosen as tokens to remove", async () => {
    const user = userEvent.setup();
    render(<TaskForm {...props} candidates={candidates} />);
    // Forty Tasks add nothing to the form until one is searched for.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryAllByRole("option", { name: /^Task/ })).toHaveLength(0);
    const field = screen.getByRole("combobox", { name: "Waits on" });
    await user.type(field, "NUMBER 3");
    await waitFor(() => expect(screen.getAllByRole("option", { name: /^Task/ })).toHaveLength(11));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(waitedOn()).toEqual(["thr_3"]));
    await user.type(field, "number 27{Enter}");
    await waitFor(() => expect(waitedOn()).toEqual(["thr_3", "thr_27"]));
    await user.click(screen.getByRole("button", { name: "Remove Task number 3" }));
    await waitFor(() => expect(waitedOn()).toEqual(["thr_27"]));
  });

  test("offers the four priorities, Normal unless another is chosen", () => {
    render(<TaskForm {...props} candidates={candidates} />);
    const priority = screen.getByLabelText<HTMLSelectElement>("Priority");
    expect([...priority.options].map(({ text }) => text)).toEqual([
      "Urgent",
      "High",
      "Normal",
      "Low",
    ]);
    expect(sent()).toMatchObject({ priority: "normal" });
  });

  test("shows again what was typed before a refusal", () => {
    const values = { ...blank, priority: "low", dependsOn: ["thr_2"], links: "https://vite.dev" };
    render(<TaskForm {...props} values={values} candidates={candidates} />);
    expect(sent()).toMatchObject({ priority: "low", links: "https://vite.dev" });
    expect(waitedOn()).toEqual(["thr_2"]);
    expect(document.querySelector("details")?.open).toBe(true);
  });

  test("asks for nothing to wait on in a Project without an open Task", () => {
    render(<TaskForm {...props} candidates={[]} />);
    expect(screen.queryByText("Waits on")).toBeNull();
  });
});

describe("the rows of the Inbox", () => {
  test("expand one at a time, with the focus left on the title", async () => {
    const user = userEvent.setup();
    const scrolled = vi.fn<() => void>();
    Element.prototype.scrollIntoView = scrolled;
    render(
      <ul>
        <li data-row="" data-open="">
          <a data-expand="" href="#thread">
            Which bundler?
          </a>
          <div data-panel="" id="panel">
            <textarea aria-label="Reply" />
          </div>
        </li>
        <li data-row="">
          <a data-expand="" href="#task">
            Write the docs
          </a>
          <div data-panel="" id="other">
            <textarea aria-label="Other reply" />
          </div>
        </li>
      </ul>,
    );
    expandRows(document);
    const first = screen.getByRole("link", { name: "Which bundler?" });
    const second = screen.getByRole("link", { name: "Write the docs" });
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(document.body);

    second.focus();
    await user.keyboard("{Enter}");
    expect(second.getAttribute("aria-expanded")).toBe("true");
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(first.closest("li")?.dataset.open).toBeUndefined();
    expect(document.activeElement).toBe(second);
    expect(scrolled).toHaveBeenCalledOnce();

    await user.keyboard("{Enter}");
    expect(document.querySelectorAll("[data-open]")).toHaveLength(0);
    expect(second.getAttribute("aria-expanded")).toBe("false");
    expect(second.getAttribute("aria-controls")).toBe("other");
    expect(globalThis.location.hash).toBe("");

    // Asked for in a new tab, it stays the link it is.
    await user.keyboard("{Meta>}");
    await user.click(second);
    await user.keyboard("{/Meta}");
    expect(document.querySelectorAll("[data-open]")).toHaveLength(0);
  });
});

/** The suggestion that Enter would choose. */
function highlighted(): string | null | undefined {
  return screen.queryAllByRole("option").find((option) => "highlighted" in option.dataset)
    ?.textContent;
}

describe("the picker of Agents and Owners", () => {
  const bot = "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD";
  const bob = "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG";
  const stranger = "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ";
  const unnamed = "own_01KBX4ZJ3W8R5Q7N2M6P9T0VYY";
  const actors: ReadonlyArray<Actor> = [
    { id: bot, kind: "agent", name: "build-bot", standing: "same_owner" },
    { id: bob, kind: "owner", name: "Bob", standing: "same_workspace" },
    { id: unnamed, kind: "owner", standing: "outsider" },
  ];

  function show(props: Partial<Parameters<typeof ActorPicker>[0]> = {}) {
    const submitted = vi.fn<(to: FormDataEntryValue | null) => void>();
    const { container } = render(
      <form
        aria-label="form"
        onSubmit={(event) => {
          event.preventDefault();
          submitted(new FormData(event.currentTarget).get("to"));
        }}
      >
        <label htmlFor="to">Addressed to</label>
        <ActorPicker id="to" name="to" actors={actors} {...props} />
        <button type="submit">Send</button>
      </form>,
    );
    const form = container.querySelector("form");
    return {
      user: userEvent.setup(),
      input: screen.getByRole<HTMLInputElement>("combobox", { name: "Addressed to" }),
      sent: () => (form === null ? undefined : new FormData(form).get("to")),
      submitted,
    };
  }

  test("suggests by name, with each one's Standing, and never an unnamed one", async () => {
    const { user, input } = show();
    await user.click(input);

    expect(input.getAttribute("aria-expanded")).toBe("true");
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "build-botsame owner",
      "BBobsame workspace",
    ]);

    await user.type(input, "@BUILD");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
    await user.clear(input);
    await user.type(input, "nobody");
    expect(await screen.findByText(/Nobody known here by that name/)).toBeTruthy();
  });

  test("works with the keyboard alone: arrows, Enter, Escape and Backspace", async () => {
    const { user, input, sent } = show();
    await user.tab();
    expect(document.activeElement).toBe(input);

    await user.keyboard("bob{Enter}");
    await waitFor(() => expect(sent()).toBe(bob));
    expect(input.value).toBe("");
    // Escape closes the list and, pressed again, drops nobody.
    await user.keyboard("{Escape}{Escape}");
    await waitFor(() => expect(input.getAttribute("aria-expanded")).toBe("false"));
    expect(sent()).toBe(bob);

    // The list opens again on the one chosen.
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(highlighted()).toContain("Bob"));
    await user.keyboard("{ArrowUp}");
    await waitFor(() => expect(highlighted()).toContain("build-bot"));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(sent()).toBe(`${bob} ${bot}`));
    await user.keyboard("{Escape}{Backspace}");
    await waitFor(() => expect(sent()).toBe(bob));
    await user.click(screen.getByRole("button", { name: "Remove Bob" }));
    await waitFor(() => expect(sent()).toBe(""));
  });

  test("takes whole identifiers pasted, of someone it does not suggest too, each once", async () => {
    const { user, input, sent } = show({ defaultValue: bot });
    await user.click(input);
    await user.paste(`${stranger}, ${bot}\n${bob}`);

    await waitFor(() => expect(sent()).toBe(`${bot} ${stranger} ${bob}`));
    expect(input.value).toBe("");
    expect(screen.getByRole("button", { name: "Remove Agent …0VZZ" })).toBeTruthy();
  });

  test("shows those chosen at first, and keeps one only where one is asked", async () => {
    const { user, input, sent } = show({ single: true, defaultValue: unnamed });
    expect(sent()).toBe(unnamed);
    expect(screen.getByRole("button", { name: "Remove Owner …0VYY" })).toBeTruthy();

    await user.click(input);
    await user.paste(bob);
    await waitFor(() => expect(sent()).toBe(bob));
  });

  test.each([
    ["a click on the button", ""],
    ["Tab, then a click", "{Tab}"],
    ["Escape, then a click", "{Escape}"],
    ["Escape twice, then a click", "{Escape}{Escape}"],
  ])("keeps a name typed but not chosen, and stops the form, on %s", async (_which, keys) => {
    const { user, input, submitted } = show({ defaultValue: bot });
    const send = screen.getByRole("button", { name: "Send" });
    await user.click(input);
    await user.type(input, "Bob");
    await screen.findByRole("option", { name: /Bob/ });
    if (keys !== "") {
      await user.keyboard(keys);
    }

    await user.click(send);
    await waitFor(() => expect(input.getAttribute("aria-expanded")).toBe("false"));

    expect(input.value).toBe("Bob");
    expect(input.validationMessage).toContain("Choose someone from the list");
    expect(submitted).not.toHaveBeenCalled();

    // Once chosen, the field is empty and the form goes.
    await user.click(input);
    await user.click(await screen.findByRole("option", { name: /Bob/ }));
    await waitFor(() => expect(input.value).toBe(""));
    await user.click(send);
    await waitFor(() => expect(submitted).toHaveBeenCalledExactlyOnceWith(`${bot} ${bob}`));
  });

  test("lets no form go with a name typed but not chosen, or with nobody where one is required", async () => {
    const { user, input } = show({ required: true });
    expect(input.validationMessage).toBe("Choose an Agent or an Owner.");
    await user.type(input, "Bob the");
    expect(input.validationMessage).toContain("Choose someone from the list");
    await user.clear(input);
    await user.paste(bob);
    await waitFor(() => expect(input.validationMessage).toBe(""));
  });
});

describe("the constellation's labels", () => {
  test("measure the room between two boxes, below zero where they overlap", () => {
    const mark = { left: 160, right: 216, top: 192, bottom: 276 };
    expect(gapBetween({ left: 100, right: 150, top: 200, bottom: 220 }, mark)).toBe(10);
    expect(gapBetween({ left: 150, right: 200, top: 260, bottom: 280 }, mark)).toBe(-16);
    expect(gapBetween({ left: 160, right: 216, top: 150, bottom: 184 }, mark)).toBe(8);
  });
});

describe("the form that creates a Project", () => {
  const workspaces = [
    { id: "ws_personal", name: "Ada's Workspace" },
    { id: "ws_team", name: "Platform team" },
  ];

  test("suggests a slug from the name until the Owner types one, and checks it as they type", async () => {
    const user = userEvent.setup();
    render(<ProjectFields values={emptyProject} workspaces={workspaces} />);
    const name = screen.getByRole("textbox", { name: "Name" });
    const slug = screen.getByRole("textbox", { name: /Slug/ });
    await user.type(name, "Café Website 2");
    expect(slug).toHaveProperty("value", "cafe-website-2");

    await user.clear(slug);
    await user.type(slug, "Web_site");
    expect(slug.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/Lowercase letters, digits and inner hyphens/)).toBeDefined();
    await user.clear(slug);
    await user.type(slug, "web-site");
    expect(slug.getAttribute("aria-invalid")).toBeNull();
    // The slug typed stays when the name changes again.
    await user.type(name, "!");
    expect(slug).toHaveProperty("value", "web-site");
  });

  test("offers a choice of Workspace only where there is more than one", () => {
    const { unmount } = render(<ProjectFields values={emptyProject} workspaces={workspaces} />);
    expect(screen.getByRole("combobox", { name: "Workspace" })).toBeDefined();
    unmount();
    const { container } = render(
      <ProjectFields values={emptyProject} workspaces={workspaces.slice(0, 1)} />,
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(container.querySelector('input[type="hidden"][name="workspace_id"]')).not.toBeNull();
  });

  test("names the field a refusal is about", () => {
    render(
      <ProjectFields
        values={{ ...emptyProject, name: "Website", slug: "website" }}
        workspaces={workspaces}
        refused={{ field: "slug", message: "This slug is taken." }}
      />,
    );
    expect(screen.getByRole("textbox", { name: /Slug/ }).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("This slug is taken.")).toBeDefined();
  });

  test("builds the body of project_create, and reads which field a refusal names", () => {
    expect(slugFrom("  --The new  API!  ")).toBe("the-new-api");
    expect(slugFrom("x".repeat(40))).toHaveLength(30);
    expect(slugProblem("")).toBeUndefined();
    expect(slugProblem("a-")).toBeDefined();
    expect(newProject({ ...emptyProject, name: "A", slug: "a" })).toEqual({
      name: "A",
      slug: "a",
      review_required: false,
    });
    expect(
      newProject({ name: "A", slug: "a", workspaceId: "ws_team", reviewRequired: true }),
    ).toEqual({ name: "A", slug: "a", review_required: true, workspace_id: "ws_team" });
    expect(fieldOf({ code: "project_slug_taken", message: "" }, true)).toBe("slug");
    expect(fieldOf({ code: "workspace_not_found", message: "" }, true)).toBe("workspace");
    // A single Workspace is not drawn: its refusal is shown as a refusal of the whole form.
    expect(fieldOf({ code: "workspace_not_found", message: "" }, false)).toBeUndefined();
    expect(fieldOf({ code: "quota_exceeded", message: "Too many writes." }, true)).toBeUndefined();
    expect(
      workspaceChoices([
        { id: "ws_team", name: "Platform team", personal: false },
        { id: "ws_personal", name: "Ada's Workspace", personal: true },
      ]),
    ).toEqual([
      { id: "ws_personal", name: "Ada's Workspace (personal)" },
      { id: "ws_team", name: "Platform team" },
    ]);
  });
});
