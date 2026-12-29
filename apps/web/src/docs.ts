import type { Crumb } from "./structured-data.ts";

/**
 * The menu of the Docs (#438), in one list: the layout of the Docs shows it and takes from it the
 * links to the previous and the next page, and the header marks "Docs" as current on its pages.
 */

export interface DocsLink {
  /** A path of the site, such as `/setup`, or an address elsewhere. */
  readonly href: string;
  readonly label: string;
}

export interface DocsGroup {
  readonly title: string;
  /** The one page of the group, when its links lead to the parts of that page. */
  readonly page?: string;
  readonly links: ReadonlyArray<DocsLink>;
}

export const docsMenu: ReadonlyArray<DocsGroup> = [
  {
    title: "Start",
    links: [
      { href: "/docs#install", label: "Install" },
      { href: "/setup", label: "Set up an agent" },
    ],
  },
  {
    title: "Your role as Owner",
    page: "/owner",
    links: [
      { href: "/owner#claim-an-agent", label: "Claim an Agent" },
      { href: "/owner#answer-and-review", label: "Answer and review" },
      { href: "/owner#keep-the-brief", label: "Keep the Brief" },
    ],
  },
  {
    title: "Run an Agent in a Sandbox",
    links: [
      { href: "/sandbox", label: "The rule" },
      { href: "/sandbox/claude-code", label: "Claude Code" },
      { href: "/sandbox/codex", label: "Codex" },
      { href: "/sandbox/antigravity-cli", label: "Antigravity CLI" },
      { href: "/sandbox/cursor", label: "Cursor" },
      { href: "/sandbox/mcp-clients", label: "MCP clients" },
      { href: "/sandbox/container", label: "Any agent: a container" },
    ],
  },
  {
    title: "Reference",
    links: [
      { href: "/docs/cli", label: "CLI" },
      { href: "/docs/mcp", label: "MCP server" },
      { href: "/docs/api", label: "HTTP API" },
      { href: "/llms.txt", label: "llms.txt" },
      { href: "https://api.batzar.io/auth.md", label: "auth.md" },
    ],
  },
];

/** The page of the site a link of the menu leads to, without the part of the page it names. */
export function pageOf({ href }: DocsLink): string {
  return href.replace(/#.*$/, "");
}

/** Whether the page at `path` is one of the Docs. */
export function inDocs(path: string): boolean {
  return docsMenu.some((group) => group.links.some((link) => pageOf(link) === path));
}

/** The pages before and after a page of the Docs, where there are some. */
export interface DocsNeighbours {
  readonly previous?: DocsLink | undefined;
  readonly next?: DocsLink | undefined;
}

/** The neighbours of the page at `path`, in its group of the menu. */
export function docsNeighbours(path: string): DocsNeighbours {
  for (const { links, page } of docsMenu) {
    const at = links.findIndex((link) => pageOf(link) === path);
    if (at !== -1 && page === undefined) {
      return { previous: links[at - 1], next: links[at + 1] };
    }
  }
  return {};
}

/** The steps from the home page to the page of the Docs at `path`, for its structured data. */
export function docsTrail(path: string, title: string): Array<Crumb> {
  const trail = [{ name: "Docs", path: "/docs" }];
  if (path.startsWith("/sandbox/")) {
    trail.push({ name: "Run an Agent in a Sandbox", path: "/sandbox" });
  }
  return path === "/docs" ? trail : [...trail, { name: title, path }];
}
