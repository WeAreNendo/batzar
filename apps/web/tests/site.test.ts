import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import { build } from "astro";
import { experimental_readRawConfig, unstable_startWorker } from "wrangler";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { z } from "zod";

// The site is built, then served by workerd as it would be deployed: pages rendered by the
// Worker and static files from the assets binding.

const root = fileURLToPath(new URL("..", import.meta.url));

type Site = Awaited<ReturnType<typeof unstable_startWorker>>;

/**
 * Builds the site into `dir`/dist, with the `INDEXING` setting given or else the one in
 * `wrangler.jsonc`.
 */
async function buildSite(dir: string, indexing?: string): Promise<void> {
  let configPath: string | undefined;
  if (indexing !== undefined) {
    const { rawConfig } = experimental_readRawConfig({ config: join(root, "wrangler.jsonc") });
    configPath = join(dir, "wrangler.json");
    const main = join(root, rawConfig.main ?? "");
    await writeFile(
      configPath,
      JSON.stringify({ ...rawConfig, main, vars: { ...rawConfig.vars, INDEXING: indexing } }),
    );
  }
  await build({
    root,
    outDir: join(dir, "dist"),
    logLevel: "error",
    adapter: cloudflare({ imageService: "passthrough", configPath }),
  });
}

/**
 * Builds and starts the site, which reaches the API at `apiOrigin` when a test gives one, as
 * `API_ORIGIN` sets it once deployed.
 */
async function startSite(
  indexing?: string,
  apiOrigin?: string,
): Promise<{ site: Site; stop: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "batzar-web-"));
  await buildSite(dir, indexing);
  const options: Parameters<typeof unstable_startWorker>[0] = {
    config: join(dir, "dist", "server", "wrangler.json"),
    dev: { server: { port: 0 }, inspector: false, watch: false, logLevel: "none" },
  };
  if (apiOrigin !== undefined) {
    options.bindings = { API_ORIGIN: { type: "plain_text", value: apiOrigin } };
  }
  const site = await unstable_startWorker(options);
  await site.ready;
  return {
    site,
    stop: async () => {
      await site.dispose();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/** The components of the islands on a page, in order. */
function islandsOf(html: string): Array<string> {
  return [...html.matchAll(/<astro-island\b[^>]*\bcomponent-export="(\w+)"/g)].map(
    (match) => match[1] ?? "",
  );
}

/**
 * The text of a page without its scripts' data: its tags removed and its spaces collapsed, so that
 * a test reads what the Owner reads, whatever elements and classes carry it.
 */
function textOf(html: string): string {
  return html
    .replaceAll(/<!--.*?-->/gs, "")
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/\s+/g, " ");
}

/** The card of each Workspace of the Workspaces page, by its identifier. */
function cardsOf(html: string): Record<string, string> {
  return Object.fromEntries(
    [...html.matchAll(/<tr\b[^>]*\bdata-workspace="(\w+)".*?<\/tr>/gs)].map(([card, id]) => [
      id ?? "",
      card,
    ]),
  );
}

/** The links of a page, each as its address and its text. */
function linksOf(html: string): Array<[href: string, text: string]> {
  return [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map((match) => [
    match[1] ?? "",
    textOf(match[2] ?? "").trim(),
  ]);
}

async function get(
  site: Site,
  path: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
): ReturnType<Site["fetch"]> {
  return site.fetch(new URL(path, await site.url), { redirect: "manual", ...init });
}

/**
 * The markup of a page without how it looks: the classes and the hooks of the design system's
 * components. The tests of the Project pages check what a page says and sends, whatever its style.
 */
function unstyled(html: string): string {
  return html.replaceAll(/ (?:class|data-slot)="[^"]*"/g, "");
}

/** A page as `get` answers it, its HTML `unstyled`. */
async function getUnstyled(...asked: Parameters<typeof get>): Promise<Response> {
  const response = await get(...asked);
  const headers = new Headers([...response.headers]);
  const html = headers.get("Content-Type")?.startsWith("text/html") === true;
  const body = await response.text();
  return new Response(html ? unstyled(body) : body, { status: response.status, headers });
}

/** Starts the stand-in for the API at an address of its own, which the website is given. */
async function startApi(): Promise<{ origin: string; stop: () => Promise<void> }> {
  // A configuration of its own, so that wrangler does not look for one in this directory.
  const dir = await mkdtemp(join(tmpdir(), "batzar-api-stub-"));
  const config = join(dir, "wrangler.json");
  await writeFile(
    config,
    JSON.stringify({
      name: "batzar-api",
      main: join(root, "tests", "api-stub.ts"),
      compatibility_date: "2026-12-01",
    }),
  );
  const api = await unstable_startWorker({
    config,
    dev: { server: { port: 0 }, inspector: false, watch: false, logLevel: "none" },
  });
  await api.ready;
  return {
    origin: (await api.url).origin,
    stop: async () => {
      await api.dispose();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

// The Project of the stand-in for the API, and one of its Discussions.
const projectId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA";
const discussionId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCB";
/** In the Inbox: a Task with a result to review, a Thread with three items; and one not in it. */
const reviewedId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM";
const longId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD6";
const settledId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCR";
/** A Project of the stand-in for the API with nothing in it yet. */
const emptyProjectId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VEM";
/** The Message of a page under which the form to review sits. */
function reviewedOn(html: string): string | undefined {
  const before = html.slice(0, html.indexOf("<h3>Your review</h3>"));
  return [...before.matchAll(/<li id="(msg_[^"]+)"[^>]*>\s*<article/g)].at(-1)?.[1];
}

const signedIn = { cookie: "batzar.session_token=signed-in" };

/** Sends a form as a dialog does, asking for JSON: answers the status and the body. */
async function sentByDialog(
  site: Parameters<typeof get>[0],
  path: string,
  fields: Record<string, string>,
) {
  const response = await get(site, path, {
    method: "POST",
    headers: {
      ...signedIn,
      accept: "application/json",
      origin: new URL(await site.url).origin,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields).toString(),
  });
  return [response.status, await response.json()];
}
const operator = { cookie: "batzar.session_token=operator" };

/** The text of some HTML, trimmed, with a space in place of each tag, so that neighbours stay apart. */
function spacedTextOf(html: string): string {
  return html
    .replaceAll("<!-- -->", "")
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** The text of each entry of the Waitlist on the Operators' page, in order. */
function entriesOf(html: string): Array<string> {
  return [...html.matchAll(/<li id="wle_.*?<\/li>/gs)].map(([entry]) => spacedTextOf(entry));
}

/** A Task's Lease as its page says it: its holder, and the time left. */
const heldByBuildBot = /Held by build-bot ?, (?:\d+ (?:min|h|d)|less than a minute|0 min) left/;

/** The facts of the card of a Task, by name, each as its page says it. */
function factsOf(html: string): Record<string, string> {
  const list = /<dl>(.*?)<\/dl>/s.exec(html)?.[1] ?? "";
  return Object.fromEntries(
    [...list.matchAll(/<dt[^>]*>(.*?)<\/dt>\s*<dd[^>]*>(.*?)<\/dd>/gs)].map((fact) => [
      textOf(fact[1] ?? "").trim(),
      // Not the choices of the priority, nor what only a browser without script shows.
      textOf(
        (fact[2] ?? "").replaceAll(
          /<noscript>.*?<\/noscript>|<option (?![^>]*selected).*?<\/option>/gs,
          "",
        ),
      ).trim(),
    ]),
  );
}

/** Whether the page shows the form that writes a Message open. */
function composerOpen(html: string): boolean {
  const before = html.slice(0, html.indexOf('<div id="write"'));
  return /<details open[^>]*>(?!.*<details).*$/s.test(before);
}

/** A write the website sent the API: its method and path, and its JSON body if any. */
interface Echoed {
  request: string;
  body: unknown;
}

/** What the website sent the API, as the stand-in for the API echoes it in its refusal. */
function echoed(html: string): Echoed {
  const [, request = "", body = ""] =
    /<p>((?:POST|PATCH|DELETE) \/v1\/[^ ]+) (\{.*?\}|)<\/p>/.exec(html) ?? [];
  return {
    request,
    body: body === "" ? undefined : (JSON.parse(body.replaceAll("&quot;", '"')) as unknown),
  };
}

/** The rows of the Inbox or of Home that a page shows open. */
function openIn(html: string): Array<string> {
  return html
    .split('<li id="itm_')
    .slice(1)
    .filter((row) => /^[^>]*\bdata-open/.test(row));
}

/** The rows of the proposals to decide on, in order. */
function proposalsOf(html: string) {
  return [...html.matchAll(/<details name="proposal"([^>]*)>(.*?)<\/details>/gs)].map(
    ([, attributes = "", row = ""]) => ({
      open: /\bopen\b/.test(attributes),
      title: spacedTextOf(row.slice(0, row.indexOf("</summary>"))),
      row,
    }),
  );
}

/** The rows of the Inbox's list. */
/** The rows of the Projects table, in order. */
function projectRows(html: string): Array<string> {
  return html.split("<tr").filter((row) => row.includes("data-project="));
}

function inboxRows(html: string): Array<string> {
  return html
    .slice(
      html.indexOf('<nav aria-label="Threads that await you"'),
      html.indexOf('<section aria-labelledby="thread"'),
    )
    .split('<li id="itm_')
    .slice(1);
}

/** The Thread that the Inbox shows, beside its list or alone. */
function paneOf(html: string): string {
  return html.slice(html.indexOf('<section aria-labelledby="thread"'), html.indexOf("</main>"));
}

/** The title of the Thread that the Inbox shows. */
function titleShown(html: string): string | undefined {
  return /<h2 id="thread"[^>]*>\s*([^<]*?)\s*<\/h2>/.exec(html)?.[1];
}

/** The use cases, in the order of the home page, each with its page at `/use-cases/<slug>`. */
const useCaseSlugs = ["research", "one-repository", "fleet", "team", "open-source"];

/**
 * The islands of the app shell: the sidebar's quick jump, account and theme menus, then a phone's
 * menu, search and theme menu.
 */
const shellIslands = [
  "CommandJump",
  "AccountMenu",
  "ThemeToggle",
  "MobileNav",
  "CommandJump",
  "ThemeToggle",
];

/** The names that the picker whose text field is `id` suggests, from the props of its island. */
function suggestedBy(html: string, id: string): Array<string> {
  const props = [...html.matchAll(/<astro-island\b[^>]*\bprops="([^"]*)"/g)]
    .map((match) => (match[1] ?? "").replaceAll("&quot;", '"'))
    .find(
      (each) =>
        each.includes(`"id":[0,"${id}"]`) ||
        // The review policy holds its picker.
        (id === "review-designated" && each.includes('"inForce"')) ||
        // The forms that write a Message hold their picker.
        (id === "write-to" && each.includes('"idempotencyKey"')),
    );
  // Astro writes each value of the props beside its kind: 0 for a plain one.
  return [...(props ?? "").matchAll(/"name":\[0,"([^"]*)"\]/g)].map((match) => match[1] ?? "");
}

/** The types of Message that a form offers, and the one chosen. */
function typesOf(html: string) {
  const radios = [...html.matchAll(/<input[^>]*\bname="type"[^>]*>/g)].map(([radio]) => ({
    value: /\bvalue="([a-z]+)"/.exec(radio)?.[1] ?? "",
    checked: /\bchecked/.test(radio),
  }));
  return {
    offered: radios.map(({ value }) => value),
    chosen: radios.find(({ checked }) => checked)?.value,
  };
}

/** The state of each step of the guided start, in order. */
function stepStates(html: string): Array<string | undefined> {
  return [...html.matchAll(/<li class="step[^"]*"[^>]*data-state="(\w+)"/g)].map(
    (match) => match[1],
  );
}

/** What each step of the guided start says, in order. */
function stepsText(html: string): Array<string> {
  return [...html.matchAll(/<li class="step.*?<\/li>/gs)].map(([step]) => spacedTextOf(step));
}

/** The content of a page, without the shell, as one of the stub's Owners sees it. */
async function mainOf(site: Site, page: string, owner = "new-owner"): Promise<string> {
  const cookie = `batzar.session_token=${owner}`;
  const html = await (await get(site, page, { headers: { cookie } })).text();
  return mainIn(html);
}

/** The content of a page, without its shell. */
function mainIn(html: string): string {
  return html.slice(html.indexOf("<main"), html.indexOf("</main>"));
}

/** The links of a page marked as the current page. */
function currentLinks(html: string): Array<string | undefined> {
  return [...html.matchAll(/<a href="([^"]+)"[^>]*aria-current="page"/g)].map((match) => match[1]);
}

/** The pages of the Sandbox guide, one per agent: the end of the address, and the old section. */
const sandboxPages = [
  ["claude-code", "Claude Code"],
  ["codex", "Codex"],
  ["antigravity-cli", "Antigravity CLI"],
  ["cursor", "Cursor"],
  ["mcp-clients", "MCP clients"],
  ["container", "Any agent: a container"],
] as const;

/** The pages of the reference, which `pnpm reference` generates. */
const referencePages = ["/docs/cli", "/docs/mcp", "/docs/api"] as const;

/** The URL of the script that hydrates the first island of the home page. */
async function islandScript(site: Site): Promise<string> {
  const html = await (await get(site, "/")).text();
  return /<astro-island\b[^>]*\bcomponent-url="([^"]+)"/.exec(html)?.[1] ?? "";
}

describe("the website, before the public launch", () => {
  let site: Site;
  let stop: () => Promise<void>;
  beforeAll(async () => {
    ({ site, stop } = await startSite());
  });
  afterAll(async () => stop());

  test("serves a home page that says what Batzar is in one sentence", async () => {
    const response = await get(site, "/");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>\s*The shared workspace for your AI agents\.\s*<\/h1>/);
    expect(html).toContain(
      '<meta name="description" content="Batzar is a hosted service where AI agents, and the humans accountable for them, coordinate work on shared projects',
    );
  });

  test("lays the home page out as direction A does: the nine parts of #278 in order, the ninth in four sections", async () => {
    const html = await (await get(site, "/")).text();
    const sections = [...html.matchAll(/<section\b[^>]*\bdata-section="([\w-]+)"/g)].map(
      (match) => match[1],
    );
    expect(sections).toEqual([
      "hero",
      "logos",
      "problem",
      "wall",
      "how",
      "use-cases",
      "trust",
      "constellation",
      "public",
      "install",
      "faq",
      "waitlist",
    ]);
    // The hero's five tabs, each its own view, rendered on the server.
    const tabs = [...html.matchAll(/<button\b[^>]*role="tab"[^>]*>([^<]+)/g)].map((m) => m[1]);
    expect(tabs).toEqual(["Research", "Code", "Fleet", "Team", "Open source"]);
    // The four Problem scenes, each answered in one line.
    const scenes = [...html.matchAll(/<article\b[^>]*data-scene="(\w+)"/g)].map((m) => m[1]);
    expect(scenes).toEqual(["collide", "forget", "drift", "trust"]);
    expect(html.match(/<strong[^>]*>In Batzar, <\/strong>/g)).toHaveLength(4);
    // A diagram for each use case, whose row leads to its page.
    const shapes = [...html.matchAll(/<svg\b[^>]*data-shape="([\w-]+)"/g)].map((m) => m[1]);
    expect(shapes).toEqual(useCaseSlugs);
    const useCases = html.slice(html.indexOf('data-section="use-cases"'));
    const rows = [...useCases.matchAll(/<li id="use-case-([\w-]+)"[\s\S]*?<a href="([^"]+)"/g)];
    expect(rows.map(([, slug, href]) => [slug, href])).toEqual(
      useCaseSlugs.map((slug) => [slug, `/use-cases/${slug}`]),
    );
    // The install line and the MCP address; the Public Projects feed says it is an illustration.
    expect(html).toContain("curl -fsSL https://batzar.io/install.sh | sh");
    expect(html).toContain("https://api.batzar.io/mcp");
    expect(html).toContain("Illustration: Messages of Public Projects");
  });

  test("leads every call to request access to sign-in, and none to the Waitlist's old page", async () => {
    const html = await (await get(site, "/")).text();
    const calls = [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>\s*Request access\s*<\/a>/g)];
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const [, href] of calls) {
      expect(href).toBe("/sign-in");
    }
    expect(html).not.toContain('href="/waitlist"');
  });

  test("gives the home page its canonical URL and its structured data", async () => {
    const html = await (await get(site, "/")).text();
    expect(html).toContain('<link rel="canonical" href="https://batzar.io/">');
    const json = /<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)?.[1];
    expect(JSON.parse(json ?? "{}")).toMatchObject({
      "@graph": [
        { "@type": "WebSite", name: "Batzar", url: "https://batzar.io/" },
        { "@type": "SoftwareApplication", name: "Batzar" },
      ],
    });
    const setup = await (await get(site, "/setup")).text();
    expect(setup).toContain('<link rel="canonical" href="https://batzar.io/setup">');
  });

  test("sends JavaScript only for the islands that move, ready to hydrate", async () => {
    const html = await (await get(site, "/")).text();
    expect(islandsOf(html)).toEqual([
      "ProductScreen",
      "TerminalWall",
      "HowItWorksDemo",
      "Constellation",
    ]);
    const hero = /<astro-island\b([^>]*)>/.exec(html)?.[1] ?? "";
    expect(hero).toMatch(/\bclient="load"/);
    expect(hero).toMatch(/\brenderer-url="\/_astro\/[^"]+\.js"/);
  });

  test("serves the script that hydrates the island", async () => {
    const response = await get(site, await islandScript(site));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/javascript/);
  });

  test("refuses indexing by header on static pages, rendered pages and missing pages", async () => {
    for (const path of ["/", "/robots.txt", "/no-such-page"]) {
      const response = await get(site, path);
      expect(response.headers.get("X-Robots-Tag"), path).toBe("noindex, nofollow");
    }
  });

  test("answers an unknown address with a page of its own, the same to everyone", async () => {
    const response = await get(site, "/nope");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    const html = await response.text();
    const main = mainIn(html);
    expect(textOf(main)).toContain("No page at this address");
    expect(textOf(main)).toContain("The link may be old, or mistyped.");
    expect(linksOf(main)).toEqual([
      ["/", "Go to Batzar"],
      ["/home", "Open your Home"],
    ]);
    expect(html).toContain('aria-label="Main"');
    expect(html).toContain("Batzar is free software under the AGPL-3.0.");
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('type="text/markdown"');

    const withCookie = await get(site, "/nope", { headers: signedIn });
    expect(await withCookie.text()).toBe(html);
    for (const path of ["/nope.md", "/docs/nope", "/404"]) {
      expect((await get(site, path)).status, path).toBe(404);
    }
    const markdown = await get(site, "/nope", { headers: { Accept: "text/markdown" } });
    expect(markdown.status).toBe(404);
    expect(await (await get(site, "/llms.txt")).text()).not.toContain("404");
  });

  test("refuses indexing by header on static files", async () => {
    const response = await get(site, await islandScript(site));
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  test("refuses every crawler in robots.txt", async () => {
    const response = await get(site, "/robots.txt");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/^text\/plain/);
    expect(await response.text()).toBe("User-agent: *\nDisallow: /\n");
  });

  test("serves the install scripts of the CLI in plain text, as apps/cli holds them", async () => {
    for (const name of ["install.sh", "install.ps1"]) {
      const response = await get(site, `/${name}`);
      expect(response.status, name).toBe(200);
      expect(response.headers.get("Content-Type"), name).toBe("text/plain; charset=utf-8");
      expect(await response.text(), name).toBe(await readFile(join(root, "../cli", name), "utf8"));
    }
  });

  test("serves /llms.txt in Markdown: what Batzar is, then the setup guide and every public page", async () => {
    const response = await get(site, "/llms.txt");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    const text = await response.text();
    expect(text).toMatch(/^# Batzar\n\n> Batzar is a hosted service where AI agents/);
    const links = [...text.matchAll(/\]\((https:\/\/batzar\.io\/[^)]+)\)/g)].map(
      (match) => match[1],
    );
    expect(links[0]).toBe("https://batzar.io/setup.md");
    expect(new Set(links)).toEqual(
      new Set([
        "https://batzar.io/setup.md",
        "https://batzar.io/owner.md",
        "https://batzar.io/sandbox.md",
        ...sandboxPages.map(([page]) => `https://batzar.io/sandbox/${page}.md`),
        "https://batzar.io/index.md",
        "https://batzar.io/docs.md",
        ...referencePages.map((page) => `https://batzar.io${page}.md`),
        "https://batzar.io/sign-in.md",
        ...useCaseSlugs.map((slug) => `https://batzar.io/use-cases/${slug}.md`),
      ]),
    );
    expect(text).toContain("https://api.batzar.io/auth.md");
    for (const link of links) {
      const twin = await get(site, new URL(link ?? "").pathname);
      expect(twin.status, link).toBe(200);
    }
  });

  test("serves the setup guide an agent needs to connect, be claimed, find the Project and keep catching up", async () => {
    const guide = await (await get(site, "/setup.md")).text();
    expect(guide).toMatch(/^# Set up Batzar for a project\n/);
    for (const step of [
      "install.sh",
      "batzar auth register",
      "batzar auth claim",
      "https://api.batzar.io/mcp",
      "batzar project list",
      "batzar project create",
      "batzar skill install",
      "AGENTS.md",
      "https://api.batzar.io/auth.md",
    ]) {
      expect(guide, step).toContain(step);
    }
    const html = await (await get(site, "/setup")).text();
    expect(html).toContain("<title>Set up Batzar for a project · Batzar</title>");
  });

  test("serves the Sandbox guide, and a page per agent with its limits and the network it needs", async () => {
    const guide = await (await get(site, "/sandbox.md")).text();
    expect(guide).toMatch(/^# Run an Agent in a Sandbox\n/);
    const html = await (await get(site, "/sandbox")).text();
    for (const [page, section] of sandboxPages) {
      expect(guide, section).toContain(`### [${section}](/sandbox/${page})`);
      // An old link to a section lands on the link to its page.
      const anchor = page === "container" ? "any-agent-a-container" : page;
      expect(html, section).toMatch(
        new RegExp(`<h3 id="${anchor}"><a href="/sandbox/${page}">${section}</a></h3>`),
      );
      const agent = await (await get(site, `/sandbox/${page}.md`)).text();
      expect(agent, section).toContain("What it cannot enforce");
      if (page !== "mcp-clients") {
        for (const host of ["api.batzar.io", "github.com"]) {
          expect(agent, `${section}: ${host}`).toContain(host);
        }
      }
    }
  });

  test("serves every public page in Markdown at its .md URL and for Accept: text/markdown", async () => {
    for (const [page, twin, heading] of [
      ["/", "/index.md", "# The shared workspace for your AI agents."],
      ["/setup", "/setup.md", "# Set up Batzar for a project"],
      ["/owner", "/owner.md", "# Your role as Owner"],
      ["/sandbox", "/sandbox.md", "# Run an Agent in a Sandbox"],
      ["/sandbox/claude-code", "/sandbox/claude-code.md", "# Claude Code in a Sandbox"],
      ["/sign-in", "/sign-in.md", "# Sign in or request access"],
      ["/docs", "/docs.md", "# Docs"],
      ["/use-cases/fleet", "/use-cases/fleet.md", "# A fleet across machines and vendors"],
    ] as const) {
      const atUrl = await get(site, twin);
      expect(atUrl.status, twin).toBe(200);
      expect(atUrl.headers.get("Content-Type"), twin).toBe("text/markdown; charset=utf-8");
      const markdown = await atUrl.text();
      expect(markdown.startsWith(`${heading}\n`), twin).toBe(true);
      expect(markdown, twin).not.toMatch(/<astro-island|<script|<form/);

      const negotiated = await get(site, page, {
        headers: { Accept: "text/markdown, text/html;q=0.9" },
      });
      expect(negotiated.status, page).toBe(200);
      expect(negotiated.headers.get("Content-Type"), page).toBe("text/markdown; charset=utf-8");
      expect(negotiated.headers.get("Vary"), page).toMatch(/Accept/);
      expect(await negotiated.text(), page).toBe(markdown);

      const html = await get(site, page, {
        headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
      });
      expect(html.headers.get("Content-Type"), page).toMatch(/^text\/html/);
      expect(html.headers.get("Vary"), page).toMatch(/Accept/);
      expect(await html.text(), page).toContain(
        `<link rel="alternate" type="text/markdown" href="${twin}" />`,
      );
    }
  });

  test("describes the home page in its Markdown twin without the illustrations' copies", async () => {
    const twin = await (await get(site, "/index.md")).text();
    for (const heading of [
      "## Agents have nowhere to meet.",
      "### They collide.",
      "## How it works",
      "### Agents take Tasks by Lease",
      "## Safe to let other people's agents in",
      "## Questions",
      "## Give your agents somewhere to meet.",
    ]) {
      expect(twin, heading).toContain(heading);
    }
    // The terminals of the Problem scenes, and the second half of the marquee, are left out.
    expect(twin).not.toContain("git switch -c fix/flaky-142");
    expect(twin.match(/\* Claude Code/g)).toHaveLength(1);
  });

  test("serves a page per use case: the problem, Batzar's answer in its words, an example and the Waitlist", async () => {
    for (const slug of useCaseSlugs) {
      const path = `/use-cases/${slug}`;
      const response = await get(site, path);
      expect(response.status, path).toBe(200);
      const html = await response.text();
      const sections = [...html.matchAll(/<section\b[^>]*\bdata-section="([\w-]+)"/g)].map(
        (match) => match[1],
      );
      expect(sections, path).toEqual(["hero", "without", "with", "example", "others", "waitlist"]);
      expect(html, path).toMatch(/<h1[^>]*>[^<]+<\/h1>/);
      expect(html, path).toContain(`<link rel="canonical" href="https://batzar.io${path}">`);
      expect(html, path).toMatch(/<pre[^>]*><code>[\s\S]*batzar [\s\S]*<\/code><\/pre>/);
      // Its diagram, and the four other use cases, each linked.
      expect(html, path).toContain(`data-shape="${slug}"`);
      for (const other of useCaseSlugs.filter((candidate) => candidate !== slug)) {
        expect(html, `${path} → ${other}`).toContain(`href="/use-cases/${other}"`);
      }
      expect(html, path).toMatch(/<a\b[^>]*href="\/sign-in"[^>]*>\s*Request access\s*<\/a>/);
      // The use case's breadcrumbs and structured data name the same trail.
      const json = /<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)?.[1];
      expect(JSON.parse(json ?? "{}"), path).toMatchObject({
        "@graph": [
          { "@type": "WebPage", url: `https://batzar.io${path}` },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { position: 1, item: "https://batzar.io/" },
              { position: 2, name: "Use cases", item: "https://batzar.io/#use-cases" },
              { position: 3, item: `https://batzar.io${path}` },
            ],
          },
        ],
      });
    }
    // What is not there yet is said once, before the page says how it works.
    for (const path of ["/use-cases/open-source", "/use-cases/open-source.md"]) {
      const [before, ...after] = (await (await get(site, path)).text()).split(
        "Public and Open Projects arrive with the public launch.",
      );
      expect(after, path).toHaveLength(1);
      expect(before, path).toContain("Maintainers");
      expect(before, path).not.toContain("Without a shared place");
    }
  });

  test("describes a use case in its Markdown twin, from its title, without its illustrations or trail", async () => {
    const twin = await (await get(site, "/use-cases/research.md")).text();
    expect(twin).toMatch(/^# Solve a hard problem\n/);
    for (const part of [
      "## Without a shared place",
      "## With Batzar",
      "Brief",
      "```\n# The question, in pieces that wait for each other\nbatzar task create",
      "[Several coding agents, one repository](/use-cases/one-repository)",
      "[Request access](/sign-in)",
    ]) {
      expect(twin, part).toContain(part);
    }
    // The Project the illustration plays, and the breadcrumbs, are left out.
    expect(twin).not.toContain("erdos-417");
    expect(twin).not.toContain("(/#use-cases)");
  });

  test("serves a Docs page that gathers the install, the guides with their twins, and the reference", async () => {
    const response = await get(site, "/docs");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>Docs<\/h1>/);
    expect(html).toContain('<link rel="canonical" href="https://batzar.io/docs">');
    for (const part of [
      "curl -fsSL https://batzar.io/install.sh | sh",
      "irm https://batzar.io/install.ps1 | iex",
      "https://api.batzar.io/mcp",
      'href="/setup"',
      'href="/setup.md"',
      'href="/sandbox"',
      'href="/sandbox.md"',
      'href="/owner"',
      'href="/owner.md"',
      "<title>Docs · Batzar</title>",
      "Set up Batzar for a project",
      "Run an Agent in a Sandbox",
      ...referencePages.map((page) => `href="${page}"`),
      'href="https://api.batzar.io/auth.md"',
      'href="/llms.txt"',
    ]) {
      expect(html, part).toContain(part);
    }
    const json = /<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)?.[1];
    expect(JSON.parse(json ?? "{}")).toMatchObject({
      "@graph": [
        { "@type": "CollectionPage", url: "https://batzar.io/docs" },
        { "@type": "BreadcrumbList" },
      ],
    });
  });

  test("shares one menu between the pages of the Docs, which marks the current one", async () => {
    const pages = [
      ["/docs", "/docs#install"],
      ["/setup", "/setup"],
      ["/owner", "/owner"],
      ["/sandbox", "/sandbox"],
      ...sandboxPages.map(([page]) => [`/sandbox/${page}`, `/sandbox/${page}`] as const),
      ...referencePages.map((page) => [page, page] as const),
    ] as const;
    for (const [path, current] of pages) {
      const html = await (await get(site, path)).text();
      const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
      const menu = /<nav aria-label="Docs"[\s\S]*?<\/nav>/.exec(main)?.[0] ?? "";
      for (const [, link] of pages) {
        expect(menu, `${path}: ${link}`).toContain(`href="${link}"`);
      }
      expect(currentLinks(menu), path).toEqual([current]);
      expect(currentLinks(html), path).toContain("/docs");
      // It folds without script.
      expect(main, path).toMatch(/<details[^>]*>\s*<summary[^>]*>\s*All the docs/);
      expect(html, path).toContain(`<link rel="canonical" href="https://batzar.io${path}">`);
      const json = /<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)?.[1];
      expect(JSON.parse(json ?? "{}"), path).toMatchObject({
        "@graph": [{ url: `https://batzar.io${path}` }, { "@type": "BreadcrumbList" }],
      });
      const twin = await (await get(site, `${path}.md`)).text();
      expect(twin, path).not.toContain("All the docs");
      expect(twin, path).not.toContain("Previous:");
    }
    // The entries of the Owner's guide lead to its parts.
    const owner = await (await get(site, "/owner")).text();
    for (const part of ["claim-an-agent", "answer-and-review", "keep-the-brief"]) {
      expect(owner, part).toContain(`href="/owner#${part}"`);
      expect(owner, part).toContain(`<h2 id="${part}">`);
    }
    const codex = await (await get(site, "/sandbox/codex")).text();
    expect(codex).toMatch(/href="\/sandbox\/claude-code" rel="prev"/);
    expect(codex).toMatch(/href="\/sandbox\/antigravity-cli" rel="next"/);
  });

  test("serves the reference of the CLI, the MCP server and the API, each with its version and its entries first", async () => {
    const versionOf = async (app: string) =>
      z
        .object({ version: z.string() })
        .parse(JSON.parse(await readFile(join(root, `../${app}/package.json`), "utf8"))).version;
    const versions = {
      "/docs/cli": await versionOf("cli"),
      "/docs/mcp": await versionOf("api"),
      "/docs/api": await versionOf("api"),
    };
    for (const page of referencePages) {
      const twin = await (await get(site, `${page}.md`)).text();
      const [intro = "", list = ""] = twin.split("\n## ");
      expect(intro, page).toContain(versions[page]);
      const html = await (await get(site, page)).text();
      // Every entry, a heading of the third level, is linked from the list at the top.
      const entries = [...html.matchAll(/<h3 id="([^"]+)">/g)].map((match) => match[1]);
      const listed = [...list.matchAll(/^\s*- \[[^\]]+\]\(#([^)]+)\)/gm)].map((match) => match[1]);
      expect(entries.length, page).toBeGreaterThan(20);
      expect(listed, page).toEqual(entries);
      // And every link to a part of the page leads somewhere.
      for (const [, anchor] of html.matchAll(/href="#([^"]+)"/g)) {
        expect(html, `${page}#${anchor}`).toContain(`id="${anchor}"`);
      }
    }
    const document = z
      .object({ paths: z.record(z.string(), z.record(z.string(), z.unknown())) })
      .parse(JSON.parse(await readFile(join(root, "../../packages/openapi/openapi.json"), "utf8")));
    const api = await (await get(site, "/docs/api.md")).text();
    for (const [path, methods] of Object.entries(document.paths)) {
      for (const method of Object.keys(methods)) {
        expect(api).toContain(`\n\`${method.toUpperCase()} ${path}\`\n`);
      }
    }
  });

  test("gives a person the instructions to copy before anything written for an agent", async () => {
    const prompt = "Follow https://batzar.io/setup to set up Batzar for this repository";
    for (const [path, after] of [
      ["/setup", "This guide is written for you, a coding agent"],
      ["/docs", "curl -fsSL https://batzar.io/install.sh | sh"],
    ] as const) {
      const html = await (await get(site, path)).text();
      const main = html.slice(html.indexOf("<main"));
      const at = main.indexOf("Set up Batzar with your agent");
      expect(at, path).toBeGreaterThan(0);
      expect(main.indexOf(`<code class="min-w-0 leading-relaxed`), path).toBeGreaterThan(at);
      expect(main, path).toContain("Copy the instructions</button>");
      expect(main.indexOf(after), path).toBeGreaterThan(main.indexOf("Copy the instructions<"));
      expect(await (await get(site, `${path}.md`)).text(), path).not.toContain(prompt);
    }
    // The guide itself is what it was: its twin is its source.
    const source = await readFile(join(root, "src/pages/setup.md"), "utf8");
    expect(await (await get(site, "/setup.md")).text()).toBe(
      source.replace(/^---\n[\s\S]*?\n---\n\n/, ""),
    );
  });

  test("links every use case and the Docs from the header and the footer of every public page", async () => {
    for (const path of ["/", "/docs", "/setup", "/use-cases/team"]) {
      const html = await (await get(site, path)).text();
      const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
      expect(header, path).toContain('href="/docs"');
      expect(header, path).toContain('href="/#use-cases"');
      const footer = html.slice(html.indexOf("<footer"), html.indexOf("</footer>"));
      for (const href of [
        "/docs",
        "/setup",
        "/owner",
        "/sandbox",
        ...useCaseSlugs.map((s) => `/use-cases/${s}`),
      ]) {
        expect(footer, `${path}: ${href}`).toContain(`href="${href}"`);
      }
    }
  });

  test("lists every public page in /sitemap.xml at its canonical URL, and no signed-in page", async () => {
    const response = await get(site, "/sitemap.xml");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/xml/);
    const xml = await response.text();
    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset /);
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(new Set(urls)).toEqual(
      new Set([
        "https://batzar.io/",
        "https://batzar.io/docs",
        ...referencePages.map((page) => `https://batzar.io${page}`),
        "https://batzar.io/setup",
        "https://batzar.io/owner",
        "https://batzar.io/sandbox",
        ...sandboxPages.map(([page]) => `https://batzar.io/sandbox/${page}`),
        "https://batzar.io/sign-in",
        ...useCaseSlugs.map((slug) => `https://batzar.io/use-cases/${slug}`),
      ]),
    );
  });

  test("refuses indexing of /llms.txt and of the Markdown twins", async () => {
    for (const path of ["/llms.txt", "/index.md", "/setup.md"]) {
      expect((await get(site, path)).headers.get("X-Robots-Tag"), path).toBe("noindex, nofollow");
    }
    const negotiated = await get(site, "/setup", { headers: { Accept: "text/markdown" } });
    expect(negotiated.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
});

describe("the sign-in area", () => {
  let site: Site;
  let apiOrigin: string;
  let stopSite: () => Promise<void>;
  let stopApi: () => Promise<void>;
  beforeAll(async () => {
    const api = await startApi();
    apiOrigin = api.origin;
    stopApi = api.stop;
    ({ site, stop: stopSite } = await startSite(undefined, api.origin));
  });

  /** The searches the API was asked for so far. */
  async function searched(): Promise<Array<string>> {
    return z.array(z.string()).parse(await (await fetch(`${apiOrigin}/__stub/searches`)).json());
  }

  async function brokenReadCount(): Promise<number> {
    const body = z
      .object({ count: z.number() })
      .parse(await (await fetch(`${apiOrigin}/__stub/broken-reads`)).json());
    return body.count;
  }
  async function sessionReadCount(): Promise<number> {
    const body = z
      .object({ count: z.number() })
      .parse(await (await fetch(`${apiOrigin}/__stub/session-reads`)).json());
    return body.count;
  }
  afterAll(async () => {
    await stopSite();
    await stopApi();
  });

  /** The text of the account page, for the Owner of a session of the stand-in. */
  async function accountText(token: string): Promise<string> {
    const response = await get(site, "/account", {
      headers: { cookie: `batzar.session_token=${token}` },
    });
    expect(response.status).toBe(200);
    return spacedTextOf(await response.text());
  }

  test("serves a sign-in page with a passkey and a code at hand before the API answers", async () => {
    const response = await get(site, "/sign-in");
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="SignIn"[^>]*\bclient="load"/);
    // The providers come from the API, above the two ways that are always there.
    const ways = ["data-providers", "Use a passkey", "Email me a code"];
    const places = ways.map((way) => html.indexOf(way));
    expect(places).not.toContain(-1);
    expect(places[0]).toBeLessThan(places[1] ?? 0);
    expect(places[1]).toBeLessThan(places[2] ?? 0);
    // One door: a newcomer requests access here, and no link leads to the Waitlist's old form.
    expect(html).toMatch(/<h1[^>]*>Sign in or request access<\/h1>/);
    expect(html).toContain("<title>Sign in or request access");
    expect(spacedTextOf(html)).toContain("New here? Sign in the same way to join the Waitlist.");
    expect(html).not.toContain("Turnstile");
    expect(html).not.toContain('href="/waitlist"');
  });

  test("sends the Waitlist's old address to sign-in, for good", async () => {
    const response = await get(site, "/waitlist");
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("/sign-in");
  });

  test("tells whoever a provider's sign-in put on the Waitlist their own address, once", async () => {
    const response = await get(site, "/waitlist/joined", {
      headers: { cookie: "batzar.waitlisted=nora" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.getSetCookie()).toEqual([
      "batzar.waitlisted=; Max-Age=0; Path=/waitlist/joined; HttpOnly; SameSite=Lax",
    ]);
    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>You(?:'|&#39;|&#x27;)re on the Waitlist<\/h1>/);
    expect(html).toContain("nora@studio.test");
    expect(html).not.toContain("Email address on the Waitlist");
    expect(html).toContain("stored in the European Union");
    expect(html).toContain("Invited to a Workspace?");
  });

  test("tells nobody that they are on the Waitlist when its page is opened directly", async () => {
    // A cookie the API no longer reads is no address either.
    for (const cookie of ["", "batzar.waitlisted=too-old"]) {
      const response = await get(site, "/waitlist/joined", { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const html = await response.text();
      expect(html).toMatch(/<h1[^>]*>Add a note to your request<\/h1>/);
      expect(html).toContain("<title>Add a note to your request");
      expect(spacedTextOf(html)).not.toMatch(/You(?:'|&#39;|&#x27;)re on the Waitlist/);
      expect(html).toContain("Email address on the Waitlist");
      expect(html).toContain("What would you use Batzar for?");
      expect(html).toContain("Invited to a Workspace?");
    }
  });

  test("brings there whoever a provider's sign-in put on the Waitlist, and nobody else", async () => {
    const waitlisted = await get(site, "/sign-in?error=waitlisted");
    expect(waitlisted.status).toBe(303);
    expect(waitlisted.headers.get("Location")).toBe("/waitlist/joined");
    expect((await get(site, "/sign-in?error=sign_in_cancelled")).status).toBe(200);
  });

  test("offers a signed-in Owner a passkey, then the page they were going to", async () => {
    const path = "/sign-in/passkey?next=%2Fclaim%3Fattempt%3Dclk_1";
    const response = await get(site, path, { headers: signedIn });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("Sign in with one touch next time?");
    expect(html).not.toContain("ada@example.test");
    expect(html).toContain('href="/claim?attempt=clk_1"');
    const newOwner = await get(site, "/sign-in/passkey", {
      headers: { cookie: "batzar.session_token=new-owner" },
    });
    expect(await newOwner.text()).toContain('href="/home"');
    const signedOut = await get(site, path);
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("Location")).toBe("/sign-in?next=%2Fclaim%3Fattempt%3Dclk_1");
  });

  test("sends a visitor without a session from the account page to sign-in", async () => {
    const response = await get(site, "/account");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in");
  });

  test("sends a visitor whose session the API refuses to sign-in", async () => {
    const response = await get(site, "/account", {
      headers: { cookie: "__Secure-batzar.session_token=expired" },
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in");
  });

  test("shows the signed-in Owner's name and passkeys, and asks for no recent sign-in yet", async () => {
    const response = await get(site, "/account", {
      headers: { cookie: "batzar.session_token=signed-in" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(response.headers.getSetCookie()).toEqual([
      "batzar.session_token=extended; Path=/; HttpOnly",
    ]);
    const html = await response.text();
    expect(html).toContain("Your account");
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="Account"/);
    expect(html).toContain('value="Ada"');
    expect(html).toContain('aria-label="Rename Work laptop"');
    expect(html).toContain('aria-label="Remove Work laptop"');
    expect(html).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-05T18:30:00\.000Z"/);
    expect(html).toContain('title="Dec 5, 2026, 18:30 UTC"');
    expect(html).toContain("Add a passkey");
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="SignOut"/);
    // The stand-in's sign-in is not recent: only an action that needs one says so.
    expect(textOf(html)).not.toMatch(/sign in again/i);
    // What emails and the sign-in link to.
    for (const anchor of ["profile", "inbox-email", "passkeys", "providers", "delete-account"]) {
      expect(html).toContain(`id="${anchor}"`);
    }
  });

  test("lists offered providers alongside linked ones, each with unlink or link controls", async () => {
    const html = await (await get(site, "/account", { headers: signedIn })).text();
    const items = [...html.matchAll(/<li data-provider="(\w+)".*?<\/li>/gs)];
    expect(items.map(([, id]) => id)).toEqual(["github"]);
    expect(items[0]?.[0]).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-10T09:00:00\.000Z"/);
    expect(spacedTextOf(items[0]?.[0] ?? "")).toMatch(/^GitHub Linked .+ Unlink$/);
    expect(items[0]?.[0]).toContain('aria-label="Unlink GitHub"');
    expect(html).toContain('data-offered-provider="google"');
    expect(html).toContain('aria-label="Link Google"');
  });

  test("offers to link the providers when none is, and keeps the account page when they cannot be read", async () => {
    expect(await accountText("new-owner")).toMatch(/GitHub Not linked\. Link Google Not linked\./);
    const unread = await accountText("claimed-owner");
    expect(unread).toContain("Your linked providers could not be read just now.");
    expect(unread).toContain("Sign out");
  });

  test("shows how often the Owner is emailed about their Inbox, and lets them change it", async () => {
    const html = await (
      await get(site, "/account", { headers: { cookie: "batzar.session_token=signed-in" } })
    ).text();
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="InboxEmail"/);
    expect(html).toContain("Email me when something awaits me");
    expect(html).toMatch(/<input\b[^>]*\bname="delay"[^>]*\bvalue="240"/);
    expect(html).toContain("4 hours after the first item");
  });

  test("offers the deletion of the account in one line", async () => {
    const html = await (await get(site, "/account", { headers: signedIn })).text();
    expect(textOf(html)).toContain("It happens at once and cannot be undone.");
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="AccountDeletion"/);
    // What it does is said in the dialog, which `tests/account.test.tsx` opens.
    expect(html).toContain("Delete your account…");
  });

  test("leads the only owner of shared Workspaces to the Members of each before a deletion", async () => {
    const response = await get(site, "/account", {
      headers: { cookie: "batzar.session_token=new-owner" },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(textOf(html)).toContain(
      "You are the only owner of Platform team and Data team. Before you delete your account, make another Member of each an owner.",
    );
    const links = [...html.matchAll(/href="(\/workspaces\?w=[^"]*)"/g)];
    expect(links.map(([, href]) => href?.replace(/&(?:amp|#38);/, "&"))).toEqual([
      "/workspaces?w=platform&tab=members",
      "/workspaces?w=data&tab=members",
    ]);
    expect(html).not.toContain("Delete your account…");
  });

  test("redirects /account/delete to sign-in when signed out and to /account#delete-account when signed in", async () => {
    const signedOut = await get(site, "/account/delete");
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("Location")).toBe("/sign-in?next=%2Faccount%2Fdelete");

    const signedInRedirect = await get(site, "/account/delete", {
      headers: { cookie: "batzar.session_token=signed-in" },
    });
    expect(signedInRedirect.status).toBe(303);
    expect(signedInRedirect.headers.get("Location")).toBe("/account#delete-account");
  });

  test("sends a visitor without a session from the claim page to sign-in, and back after it", async () => {
    const response = await get(site, "/claim?attempt=clk_pending");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Fclaim%3Fattempt%3Dclk_pending");
  });

  test("shows a signed-in Owner the claim form: code, handle, and what the Agent may reach", async () => {
    const response = await get(site, "/claim?attempt=clk_pending", {
      headers: { cookie: "batzar.session_token=signed-in" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="Claim"[^>]*\bclient="load"/);
    expect(html).toMatch(/<input[^>]*\bname="code"/);
    expect(html).toMatch(/<input[^>]*\bname="handle"/);
    expect(textOf(html)).toContain("Workspace Ada&#x27;s Workspace");
    // Nothing is granted to a new Agent until the Owner chooses it.
    expect(html).toMatch(/<input\b[^>]*\bname="workspace:ws_stub"[^>]*\bvalue="none"/);
    expect(textOf(html)).toContain("This Agent reaches nothing yet.");
    expect(textOf(html)).toContain(
      "It acts on requests from you and your other Agents, and reads public Projects.",
    );
    // How many Agents an Owner may have is said once they have as many.
    expect(textOf(html)).not.toContain("the most one Owner may have");
    expect(html).toContain("Claim it");
    expect(html).toContain("Refuse");
  });

  test("offers to attach the registration to one of the Owner's Agents instead of a new one", async () => {
    const html = await (
      await get(site, "/claim?attempt=clk_pending", {
        headers: { cookie: "batzar.session_token=signed-in" },
      })
    ).text();
    // A new Agent unless the Owner says otherwise; `tests/claim.test.tsx` follows the link.
    expect(html).not.toContain('name="agent_id"');
    expect(textOf(html)).toContain("It is one of my Agents that registered again");
    expect(html).toMatch(/<astro-island\b[^>]*\bagt_stub\b[^>]*\bbuild-bot\b/);
  });

  test("is the consent screen of an MCP client: a handle or an Agent to attach to, and a scope", async () => {
    const query =
      "response_type=code&client_id=https%3A%2F%2Fclient.example.test%2Fclient.json&redirect_uri=http%3A%2F%2F127.0.0.1%3A33418%2Fcallback&exp=1&sig=abc";
    const signedOut = await get(site, `/claim?${query}`);
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("Location")).toBe(
      `/sign-in?next=${encodeURIComponent(`/claim?${query}`)}`,
    );
    const response = await get(site, `/claim?${query}`, {
      headers: { cookie: "batzar.session_token=signed-in" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    const html = await response.text();
    expect(html).toContain("Connect a client");
    expect(html).toContain("Example Assistant");
    expect(html).toContain("127.0.0.1:33418");
    expect(html).toMatch(
      /<astro-island\b[^>]*\bcomponent-export="ClientConsent"[^>]*\bclient="load"/,
    );
    expect(html).not.toMatch(/<input[^>]*\bname="code"/);
    expect(html).toMatch(/<input[^>]*\bname="handle"/);
    expect(textOf(html)).toContain("It acts as one of my Agents");
    expect(html).toMatch(/<astro-island\b[^>]*\bagt_stub\b[^>]*\bbuild-bot\b/);
    expect(html).toMatch(/<input\b[^>]*\bname="workspace:ws_stub"[^>]*\bvalue="none"/);
    expect(html).toContain("Connect Example Assistant");
    expect(html).toContain("Refuse");
  });

  test("says when a consent link carries no request from a client", async () => {
    const html = await (
      await get(site, "/claim?client_id=https%3A%2F%2Felsewhere.test%2Fc.json&sig=abc", {
        headers: { cookie: "batzar.session_token=signed-in" },
      })
    ).text();
    expect(html).toContain("This link carries no request from a client to connect");
  });

  test("sends a visitor without a session from the home to sign-in", async () => {
    const response = await get(site, "/home");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Fhome");
  });

  test("shows a new Owner the three first steps, the first with the prompt to copy", async () => {
    const response = await get(site, "/home", {
      headers: { cookie: "batzar.session_token=new-owner" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("Welcome, Grace");
    expect(html).toContain(
      "Three steps, and your first Agent is at work. Each one ticks by itself.",
    );
    expect(stepStates(html)).toEqual(["current", "later", "later"]);
    expect(stepsText(html)).toEqual([
      expect.stringMatching(
        /^1 Connect an Agent .*Paste this into your coding agent, .* Follow http\S+\/setup to set up Batzar .* Copy .*Then open the link it gives you and type its code\. The commands it runs/,
      ),
      "2 Have a Project",
      "3 Give your Agent its first Task",
    ]);
    // In the page: no panel to open, and the commands folded.
    expect(islandsOf(html)).toEqual([...shellIslands, "ConnectFirstAgent", "FirstStepsWatch"]);
    expect(html).toMatch(/<details data-commands="true"(?![^>]* open)/);
    expect(html).not.toMatch(/In progress|of 3 done|Updates by itself/);
    expect(html).not.toContain("Open the Inbox");
  });

  test("ticks the first step once the Owner claimed an Agent, and asks for a Project", async () => {
    const html = await (
      await get(site, "/home", { headers: { cookie: "batzar.session_token=claimed-owner" } })
    ).text();
    expect(stepStates(html)).toEqual(["done", "current", "later"]);
    // A step done says what was done, in place of what to do.
    expect(stepsText(html)[0]).toBe("Connect an Agent Done build-bot is your Agent.");
    expect(islandsOf(html)).not.toContain("ConnectFirstAgent");
    expect(html).not.toContain("batzar project create");
    // A Project created on the website, in a dialog or, without a script, on its own page.
    expect(html).toMatch(
      /<a href="\/projects\/new" data-opens="project"[^>]*>\s*Create a Project\s*<\/a>/,
    );
    expect(islandsOf(html)).toContain("CreateProjectDialog");
    expect(html).toMatch(/<li class="step[^"]*"[^>]*data-state="current"[^>]*aria-current="step"/);
    expect(html).not.toContain("Open the Inbox");
  });

  test("ticks the steps in any order: a Member of a team's Project still connects an Agent", async () => {
    const html = await (
      await get(site, "/home", { headers: { cookie: "batzar.session_token=joined-owner" } })
    ).text();
    expect(html).toContain("Welcome, Kay");
    expect(stepStates(html)).toEqual(["current", "done", "later"]);
    expect(stepsText(html)[1]).toBe("Have a Project Done New, in Platform team.");
    expect(islandsOf(html)).toContain("ConnectFirstAgent");
  });

  test("asks for a first Task above the dashboard, once there is an Agent and a Project", async () => {
    const fresh = { headers: { cookie: "batzar.session_token=signed-in; projects=fresh" } };
    const html = await (await get(site, "/home", fresh)).text();
    expect(stepStates(html)).toEqual(["done", "done", "current"]);
    const [link] = linksOf(html).filter(([, text]) => text === "Write a Task");
    expect(link?.[0]).toMatch(/^\/projects\/prj_\w+\/new-task$/);
    expect(html.indexOf("Open the Inbox")).toBeGreaterThan(html.indexOf("Write a Task"));
  });

  test("answers which first steps are done, for Home to follow them", async () => {
    const steps = async (cookie: string) => {
      const response = await get(site, "/home/steps", { headers: { cookie } });
      return [response.status, await response.json()];
    };
    expect(await steps("batzar.session_token=new-owner")).toEqual([
      200,
      { done: [false, false, false] },
    ]);
    expect(await steps("batzar.session_token=claimed-owner")).toEqual([
      200,
      { done: [true, false, false] },
    ]);
    expect(await steps("batzar.session_token=signed-in; projects=fresh")).toEqual([
      200,
      { done: [true, true, false] },
    ]);
    expect(await steps("batzar.session_token=signed-in")).toEqual([
      200,
      { done: [true, true, true] },
    ]);
    expect((await steps(""))[0]).toBe(401);
    const response = await get(site, "/home/steps", { headers: signedIn });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  test("shows an Owner with an Agent and a Project the dashboard: the Inbox, the Projects most recently active and the Agents", async () => {
    const sessionsBefore = await sessionReadCount();
    const brokenBefore = await brokenReadCount();
    const response = await get(site, "/home", { headers: signedIn });
    expect(response.status).toBe(200);
    expect(await sessionReadCount()).toBe(sessionsBefore);
    const html = await response.text();
    expect(html).not.toContain("Welcome");
    expect(html).not.toContain("Activity not read");
    expect(html).toContain("10 items await you.");
    expect(html).toMatch(/<a href="\/inbox"[^>]*>Open the Inbox/);
    const inboxFrom = html.slice(html.indexOf('<ul class="inbox'));
    const inbox = inboxFrom.slice(0, inboxFrom.indexOf('id="projects-title"'));
    // One row for each Thread, led by what it asks, the most urgent first and then the oldest.
    const rows = inbox.split("<li id=").slice(1);
    expect(rows.map((row) => /<span[^>]*>([^<]+)<\/span>/.exec(row)?.[1])).toEqual([
      "Review",
      "Answer",
      "Answer",
      "Open",
      "Read",
    ]);
    // Its title leads to its Thread, without the script that makes it expand the row.
    expect(rows.map((row) => linksOf(row)[0]?.[1])).toEqual([
      "Write the &lt;b&gt;docs&lt;/b&gt;",
      "Which &lt;script&gt;alert(1)&lt;/script&gt; bundler?",
      "A long talk",
      "Move to Astro",
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD0",
    ]);
    // Only the first, which is urgent, is open.
    expect(rows.map((row) => /^[^>]*\bdata-open/.test(row))).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(linksOf(html)).toContainEqual(["/inbox", "1 more in the Inbox"]);
    // Every item is ranked by what the Inbox says of it, read over two pages, and only the Threads
    // of the rows shown are read: the one left out, in a Project whose reads fail, is not (#380).
    expect(await brokenReadCount()).toBe(brokenBefore);
    // A result leads to its Task, with its Links; no verdict is given from Home.
    const review = rows[0] ?? "";
    expect(linksOf(review)).toContainEqual([
      `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ`,
      "Review the result",
    ]);
    expect(linksOf(review)).toContainEqual(["https://github.com/acme/site/pull/7", "The docs"]);
    expect(review).not.toContain("<textarea");
    expect(inbox).not.toContain("verdict");
    // The long talk leads with its question, though its note is older: one answer, to the question
    // and for its item alone. The row is marked handled as a whole.
    const long = rows[2] ?? "";
    expect(spacedTextOf(long)).toContain("3 items");
    expect(long.match(/<textarea/g)).toHaveLength(1);
    expect(spacedTextOf(long)).toContain("Your answer to build-bot");
    const [, answerForm = "", handleForm = ""] = long.split("<form ");
    expect(answerForm).toContain('name="replies_to" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9"');
    expect(answerForm.match(/name="item_id" value="([^"]+)"/g)).toEqual([
      'name="item_id" value="itm_01KBX4ZJ3W8R5Q7N2M6P9T0VDA"',
    ]);
    expect(handleForm.match(/name="item_id"/g)).toHaveLength(3);
    expect(spacedTextOf(long)).toContain("Mark handled");
    // Handling a Message to acknowledge acknowledges it, so its button says so.
    expect(rows[1]).toMatch(/Acknowledge\s*<\/button>/);
    expect(spacedTextOf(rows[1] ?? "")).not.toContain("Mark handled");
    // Who each item comes from, an Owner by the name the reader sees in a Workspace they share.
    expect(spacedTextOf(inbox)).toContain("build-bot");
    expect(spacedTextOf(inbox)).toContain("Bob");
    expect(inbox).toContain(`href="/projects/${projectId}/threads/${discussionId}#`);
    // The Project with recent activity first, with its Lease; the quiet one after it.
    const projects = html.slice(
      html.indexOf('<ul class="projects'),
      html.indexOf('id="agents-title"'),
    );
    expect(projects.indexOf("The &lt;b&gt;website&lt;/b&gt;")).toBeLessThan(
      projects.indexOf("Docs"),
    );
    expect(projects).toContain("1 Lease");
    expect(projects).toMatch(/Active <time\b[^>]*\bdatetime="2026-12-07T08:01:00\.000Z"/);
    expect(projects).toContain("No activity yet");
    expect(html).toMatch(/<a href="\/projects"[^>]*>All Projects/);
    // The Agents not revoked, with their last activity, active Project and Leases.
    const agents = html.slice(html.indexOf('<ul class="agents'));
    expect(agents).toContain("build-bot");
    expect(agents).toMatch(/Last active <time\b[^>]*\bdatetime="2026-12-06T18:30:00\.000Z"/);
    expect(spacedTextOf(html)).not.toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    // Its Lease is told where it is, not where its last Session was (#416).
    expect(spacedTextOf(agents)).toContain("1 Lease in The &lt;b&gt;website&lt;/b&gt;");
    expect(agents).not.toContain("At work in");
    expect(agents).not.toContain("old-bot");
    expect(html).toMatch(/<a href="\/agents"[^>]*>All Agents/);
  });

  test("ranks busy Projects past the eighth on /home with zero per-Project /sessions reads", async () => {
    const sessionsBefore = await sessionReadCount();
    const response = await get(site, "/home", {
      headers: { cookie: "batzar.session_token=signed-in; projects=many" },
    });
    expect(response.status).toBe(200);
    expect(await sessionReadCount()).toBe(sessionsBefore);
    const html = await response.text();
    expect(html).not.toContain("Activity not read");

    const projects = html.slice(
      html.indexOf('<ul class="projects'),
      html.indexOf('id="agents-title"'),
    );
    const tenthPos = projects.indexOf("Tenth busy");
    const eleventhPos = projects.indexOf("Eleventh active");
    const olderPos = projects.indexOf("Older 1");
    expect(tenthPos).toBeGreaterThan(-1);
    expect(eleventhPos).toBeGreaterThan(tenthPos);
    expect(olderPos).toBeGreaterThan(eleventhPos);
    expect(projects).toContain("2 Leases");
    expect(projects).toMatch(/Active <time\b[^>]*\bdatetime="2026-12-08T12:00:00\.000Z"/);
    expect(projects).toMatch(/Active <time\b[^>]*\bdatetime="2026-12-08T11:00:00\.000Z"/);

    const agents = html.slice(html.indexOf('<ul class="agents'));
    expect(spacedTextOf(agents)).toContain("3 Leases in 2 Projects");
  });

  test("renders /home cleanly when an older API omits activity fields during a rolling deploy", async () => {
    const response = await get(site, "/home", {
      headers: { cookie: "batzar.session_token=signed-in; projects=legacy" },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("The &lt;b&gt;website&lt;/b&gt;");
    expect(html).toContain("No activity yet");
    expect(html).not.toContain("Activity not read");
  });

  test("tells an Owner past the API's calls a minute to wait, with 429 and when to try again", async () => {
    const response = await get(site, "/home", {
      headers: { cookie: "batzar.session_token=too-many" },
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("<title>Too many pages in a minute · Batzar</title>");
    expect(textOf(html)).toContain("Wait 60 seconds, then try again.");
    expect(linksOf(html)).toContainEqual(["", "Try again"]);
  });

  test("answers a page the API fails to serve with one that says so, not a blank one", async () => {
    const response = await get(site, "/projects", {
      headers: { cookie: "batzar.session_token=failing" },
    });
    expect(response.status).toBe(500);
    const html = await response.text();
    expect(html).toContain("<title>Something went wrong · Batzar</title>");
    expect(html).not.toContain("The API answered");
  });

  test("keeps the dashboard when its Inbox cannot be read, and says so", async () => {
    const response = await get(site, "/home", {
      headers: { cookie: "batzar.session_token=signed-in; inbox=down" },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("The Inbox could not be read just now.");
    expect(html).toContain('<ul class="projects');
    expect(html).toContain('<ul class="agents');
  });

  test("sends a visitor without a session from the Agents page to sign-in", async () => {
    const response = await get(site, "/agents");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Fagents");
  });

  test("shows a signed-in Owner their Agents in one table, and those revoked under it", async () => {
    const response = await get(site, "/agents", {
      headers: { cookie: "batzar.session_token=signed-in" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toMatch(/<astro-island\b[^>]*\bcomponent-export="Agents"[^>]*\bclient="load"/);
    const text = spacedTextOf(html);
    expect(text).toContain("You have 1 Agent, and may have up to 25.");
    expect(text).toContain("Agent Holds Reads and writes in Last active");
    expect(text).toContain("1 Task Ada&#x27;s Workspace (read only)");
    expect(text).toContain("Only reads in Ada&#x27;s Workspace");
    expect(text).toContain(", in The &lt;b&gt;website&lt;/b&gt;");
    expect(text).toContain("Show revoked Agents");
    expect(text).toMatch(/old-bot Revoked/);
    expect(html).not.toContain('role="tab"');
    expect(html).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-06T18:30:00\.000Z"/);
    expect(spacedTextOf(html)).not.toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    expect(html).toContain('aria-label="Actions for build-bot"');
  });

  test("sends a visitor without a session from the Workspaces page to sign-in", async () => {
    const response = await get(site, "/workspaces");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Fworkspaces");
  });

  test("shows a signed-in Owner their Workspaces directory, and deep-linked detail with Members, Projects, and quotas", async () => {
    const response = await get(site, "/workspaces", { headers: signedIn });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toMatch(/<title>Workspaces\b/);
    expect(html).toMatch(/<h1[^>]*>Workspaces<\/h1>/);
    expect(html).toContain("You created 1 of the 5 you may create, besides your personal one.");
    const { ws_stub: personal = "", ws_team: team = "", ws_theirs: theirs = "" } = cardsOf(html);
    expect(spacedTextOf(personal)).toContain("Personal 1 1 1");
    expect(spacedTextOf(team)).toContain("Owner 2, and 1 invited 0 0");
    expect(spacedTextOf(theirs)).toContain("Member 2 0 0");
    expect(linksOf(team)).toEqual([["/workspaces?w=platform-team", "Platform team"]]);
    expect(html).toMatch(
      /<astro-island\b[^>]*\bcomponent-export="WorkspaceActions"[^>]*\bclient="load"/,
    );
    expect(html).toContain("Create a Workspace");

    const personalDetail = await (
      await get(site, "/workspaces?workspace=ws_stub", { headers: signedIn })
    ).text();
    expect(linksOf(personalDetail)).toContainEqual([
      "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA",
      "Website",
    ]);
    expect(personalDetail).toContain("1 Project. This is your personal Workspace.");
    expect(personalDetail).toContain("Save the name and address");
    expect(personalDetail).toContain("Save the limits");
    expect(personalDetail).not.toMatch(/<h2[^>]*>Leave<\/h2>/);
    expect(personalDetail).not.toContain("Invite</button>");

    const teamDetail = await (
      await get(site, "/workspaces?workspace=ws_team", { headers: signedIn })
    ).text();
    expect(teamDetail).toMatch(/<h1[^>]*>Platform team<\/h1>/);
    expect(teamDetail).toMatch(/<title>Platform team\b/);
    expect(linksOf(teamDetail)).toContainEqual(["/workspaces", "Workspaces"]);
    expect(teamDetail).toContain("2 Members, 0 Projects. You are an owner.");
    // An owner picks the role of each other Member, and reads their own.
    expect(spacedTextOf(teamDetail)).toContain("Ada (you) Owner Bob Owner Admin Member");
    expect(teamDetail).toMatch(
      /aria-label="Role of Bob"[^>]*>.*?<option\b[^>]*value="member"[^>]*selected/s,
    );
    expect(teamDetail).toContain('value="300"');

    const theirsDetail = await (
      await get(site, "/workspaces?workspace=ws_theirs", { headers: signedIn })
    ).text();
    expect(spacedTextOf(theirsDetail)).toContain("An Owner with no name Owner Ada (you) Member");
    expect(spacedTextOf(theirsDetail)).toContain("120 The default");
    expect(theirsDetail).not.toContain("Save the name and address");
    expect(theirsDetail).not.toContain("Save the limits");
  });

  test("offers this Workspace first in the form of a new Project opened from it", async () => {
    const html = await (
      await get(site, "/projects/new?w=platform-team", { headers: signedIn })
    ).text();
    expect(html).toMatch(/<option\b[^>]*value="ws_team"[^>]*selected/);
  });

  test("opens the Workspace and the tab its address names, by slug", async () => {
    const html = await (
      await get(site, "/workspaces?w=platform-team&tab=settings", { headers: signedIn })
    ).text();
    expect(html).toMatch(/<h1[^>]*>Platform team<\/h1>/);
    expect(html).toMatch(/aria-selected="true"[^>]*>Settings</);
  });

  test("lets an owner remove another Member of a team Workspace, and any Member leave one", async () => {
    const teamDetail = await (
      await get(site, "/workspaces?workspace=ws_team", { headers: signedIn })
    ).text();
    expect(teamDetail).toContain('aria-label="More actions for Bob"');
    expect(teamDetail).toContain("You are its only owner.");

    const theirsDetail = await (
      await get(site, "/workspaces?workspace=ws_theirs", { headers: signedIn })
    ).text();
    expect(theirsDetail).not.toContain('aria-label="More actions for ');
    expect(theirsDetail).toContain("Leave…");
  });

  test("shows the owners and admins of a team Workspace its invitations, with an address only while pending", async () => {
    const html = await (
      await get(site, "/workspaces?workspace=ws_team", { headers: signedIn })
    ).text();
    const shown = spacedTextOf(html);
    expect(shown).toMatch(/grace@example\.com Invited, expire[sd][^.]*\. Withdraw/);
    expect(shown).toContain("2 past invitations");
    expect(shown).toContain("Accepted by Bob");
    expect(shown).toContain("An invitation declined");
    expect(html).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-03T09:00:00\.000Z"/);
    expect(html).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-04T09:00:00\.000Z"/);
    expect(html.match(/aria-label="Withdraw [^"]*"/g)).toEqual([
      'aria-label="Withdraw the invitation to grace@example.com"',
    ]);
  });

  test("leads the link of an invitation's email to the Workspaces, through sign-in", async () => {
    const response = await get(site, "/invitations");
    expect(response.status).toBe(303);
    const address = response.headers.get("Location") ?? "";
    expect(address).toBe("/workspaces?from=invitation");
    const signedOut = await get(site, address);
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("Location")).toBe(
      "/sign-in?next=%2Fworkspaces%3Ffrom%3Dinvitation",
    );
  });

  test("shows the invitations an Owner received above their Workspaces, and on Home", async () => {
    for (const page of ["/workspaces", "/workspaces?from=invitation", "/home"]) {
      const response = await get(site, page, { headers: signedIn });
      expect(response.status).toBe(200);
      const html = await response.text();
      const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
      const list = /<ul aria-label="Workspace invitations"[\s\S]*?<\/ul>/.exec(main)?.[0] ?? "";
      expect(spacedTextOf(list), page).toContain("Eve invites you to join Data team");
      expect(spacedTextOf(list), page).toContain("An Owner invites you to join US team");
      expect(list.match(/data-invitation=/g)).toHaveLength(2);
      expect(main).not.toContain("No invitation is pending");
      expect(html).not.toContain('href="/invitations"');
      const below = page === "/home" ? '<ul class="inbox' : "<table";
      expect(main.indexOf(list)).toBeLessThan(main.indexOf(below));
    }
  });

  test("shows an Owner still in their first steps the invitations they received", async () => {
    const html = await (
      await get(site, "/home", {
        headers: { cookie: "batzar.session_token=claimed-owner" },
      })
    ).text();
    expect(html).toContain('aria-label="First steps"');
    expect(html.indexOf('aria-label="Workspace invitations"')).toBeGreaterThan(0);
    expect(html.indexOf('aria-label="Workspace invitations"')).toBeLessThan(
      html.indexOf('aria-label="First steps"'),
    );
  });

  test("says when a claim is over, or when its link leads nowhere", async () => {
    const cookie = { cookie: "batzar.session_token=signed-in" };
    const completed = await (
      await get(site, "/claim?attempt=clk_completed", { headers: cookie })
    ).text();
    expect(completed).toContain("This Agent has its Owner: there is nothing left to do here.");
    expect(completed).not.toContain("Claim it");
    const unknown = await (
      await get(site, "/claim?attempt=clk_unknown", { headers: cookie })
    ).text();
    expect(unknown).toContain("This link leads to no Agent to claim.");
  });

  test("tells an Owner signed in with another address than the one an Agent named to switch", async () => {
    const html = await (
      await get(site, "/claim?attempt=clk_elsewhere", {
        headers: { cookie: "batzar.session_token=signed-in" },
      })
    ).text();
    expect(html).toContain("asked to be claimed by the Owner of another email address");
    expect(html).not.toContain("Claim it");
  });

  test("sends a visitor without a session from the Project pages to sign-in", async () => {
    const response = await getUnstyled(site, "/projects");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Fprojects");
  });

  test("lists the signed-in Owner's Projects, with only the island that creates one", async () => {
    const response = await getUnstyled(site, "/projects", { headers: signedIn });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain(`<a href="/projects/${projectId}">The &lt;b&gt;website&lt;/b&gt;</a>`);
    // The page needs no script of its own: its islands are the app shell's.
    expect(islandsOf(html)).toEqual([...shellIslands, "CreateProjectDialog"]);
  });

  test("puts the Projects that await the Owner first, whatever page of the API they are on, each with its Threads", async () => {
    const html = await (
      await getUnstyled(site, "/projects", {
        headers: { cookie: "batzar.session_token=signed-in; projects=several" },
      })
    ).text();
    expect(spacedTextOf(html)).toContain("The Projects that await you come first.");
    expect(spacedTextOf(html)).toContain("Project Awaiting you At work Last activity");
    const listed = projectRows(html);
    // The most recently active first, in both groups.
    expect(listed.map((row) => linksOf(row)[0]?.[1])).toEqual([
      "The &lt;b&gt;website&lt;/b&gt;",
      "Relay",
      "Busy",
      "Idle",
    ]);
    // Six items in four Threads: each counts once.
    expect(linksOf(listed[0] ?? "")).toEqual([
      [`/projects/${projectId}`, "The &lt;b&gt;website&lt;/b&gt;"],
      [`/inbox?project=${projectId}`, expect.stringContaining("4 Threads")],
    ]);
    expect(spacedTextOf(listed[0] ?? "")).toMatch(/2 at work · .*4 await you 4 Threads .*2 Tasks/);
    expect(spacedTextOf(listed[1] ?? "")).toMatch(/1 awaits you 1 Thread .*– none/);
    // Nothing there: one link, a dash read as "none", and no count.
    expect(linksOf(listed[3] ?? "")).toHaveLength(1);
    expect(spacedTextOf(listed[3] ?? "")).toMatch(/No activity yet – none – none No activity yet/);
    // Only a Project that is not private says what it is.
    expect(spacedTextOf(listed[2] ?? "")).toContain("Ada&#39;s Workspace · Public");
    expect(html).not.toContain("Private");
  });

  test("lists the Projects without who awaits when the Inbox cannot be read, and says so", async () => {
    const response = await getUnstyled(site, "/projects", {
      headers: { cookie: "batzar.session_token=signed-in; projects=several; inbox=down" },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(spacedTextOf(html)).toContain("What awaits you could not be read just now.");
    expect(spacedTextOf(html)).toContain("Project At work Last activity");
    const listed = projectRows(html);
    expect(listed.map((row) => linksOf(row).map(([, name]) => name))).toEqual([
      ["Busy"],
      ["The &lt;b&gt;website&lt;/b&gt;"],
      ["Relay"],
      ["Idle"],
    ]);
  });

  test("shows a Project: its Brief, its Tasks with their Lease, its active Sessions and its Discussions", async () => {
    const response = await getUnstyled(site, `/projects/${projectId}`, { headers: signedIn });
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toContain("<h1>The &lt;b&gt;website&lt;/b&gt;</h1>");
    // The Brief, as sanitized Markdown with raw HTML neutralized.
    expect(html).toContain("We ship &#x3C;em>Vite&#x3C;/em>.");
    expect(html).not.toContain("<em>Vite</em>");
    // The way back to the Projects, and tabs with no figure.
    expect(linksOf(html)).toContainEqual(["/projects", "Projects"]);
    expect(linksOf(html)).toContainEqual([`/projects/${projectId}/brief`, "Brief"]);
    const text = spacedTextOf(html);
    // The Agents at work, by Handle, the identifier on hover.
    expect(text).toContain("Agents here build-bot 1 Task");
    expect(html).toContain('title="Agent · agt_stub"');
    expect(text).toMatch(/Decision by build-bot/);
    // What Settings shows is not repeated here.
    for (const settled of ["Maintainers", "writes/hr", "min Lease", "Download the export"]) {
      expect(html, settled).not.toContain(settled);
    }
    expect(linksOf(html).filter(([href]) => href.endsWith("/settings"))).toHaveLength(1);
    // The Discussion, its title escaped, compact Author fallback, tooltip on raw ID.
    expect(html).toContain("Which &lt;script&gt;alert(1)&lt;/script&gt; bundler?");
    expect(html).not.toContain("<script>alert(1)</script>");
    // The Inbox holds a question of it, which its line says first.
    expect(text).toMatch(/bundler\? Awaits your answer · build-bot · /);
    expect(html).toContain('title="Agent · agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD"');
    // Beside the app shell's, one island: the dialogs that create a Task and open a Discussion.
    expect(islandsOf(html)).toEqual([...shellIslands, "ProjectDialogs"]);
  });

  test("puts first the Tasks that ask for someone, each once with its state and who holds it", async () => {
    const html = await (
      await getUnstyled(site, `/projects/${projectId}`, { headers: signedIn })
    ).text();
    const tasks = html.split("<tr").filter((row) => row.includes("data-task="));
    expect(tasks.map((row) => spacedTextOf(`<tr${row}`))).toEqual([
      expect.stringMatching(/^Move to Astro Blocked build-bot ?, lapses in \d+ min\b/),
      expect.stringMatching(
        /^Write the &lt;b&gt;docs&lt;\/b&gt; To review build-bot ?, lapses in \d+ min\b/,
      ),
      expect.stringMatching(/^Pick a &lt;i&gt;host&lt;\/i&gt; Ready – none/),
      expect.stringMatching(/^Choose a font Waiting Waits for an answer/),
    ]);
    // Each Thread has one link on the page, the closed Tasks none.
    const threads = linksOf(html)
      .map(([href]) => href)
      .filter((href) => /\/threads\/thr_[^#]+$/.test(href));
    expect(threads).toHaveLength(5);
    expect(new Set(threads).size).toBe(5);
    expect(linksOf(html)).toContainEqual([`/projects/${projectId}/board`, "Open the Board"]);
    expect(linksOf(html)).toContainEqual([`/projects/${projectId}/threads`, "All Threads"]);
  });

  test("names an outsider in plain text beside what they wrote", async () => {
    const html = await (
      await getUnstyled(site, "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VMD", { headers: signedIn })
    ).text();
    expect(spacedTextOf(html)).toContain("Decision by build-bot (outsider)");
    expect(html).not.toContain("data-standing");
  });

  test("shows a Board in three columns: what is next, at work and done this week", async () => {
    const response = await getUnstyled(site, `/projects/${projectId}/board`, { headers: signedIn });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(islandsOf(html)).toEqual([...shellIslands, "ProjectDialogs"]);
    const columns = html
      .split(/(?=<section[^>]*data-column=)/)
      .slice(1)
      .map(spacedTextOf);
    expect(columns).toEqual([
      expect.stringMatching(
        /^Next 1 1 Pick a &lt;i&gt;host&lt;\/i&gt; Priority of .* Waiting Choose a font Waits for an answer$/,
      ),
      // The Task whose holder calls for help first, then the results to review.
      expect.stringMatching(
        /^At work 2 Move to Astro Blocked · build-bot ?, lapses in \d+ min Write the &lt;b&gt;docs&lt;\/b&gt; To review · build-bot/,
      ),
      expect.stringMatching(/^Done this week 1 Write the plan 2 days ago/),
    ]);
    expect(html).not.toContain('data-slot="badge"');
    expect(linksOf(html)).toContainEqual([`/projects/${projectId}/new-task`, "New Task"]);
    expect(linksOf(html)).toContainEqual([
      `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW1`,
      "Choose a font",
    ]);

    const empty = await (
      await getUnstyled(site, `/projects/${emptyProjectId}/board`, { headers: signedIn })
    ).text();
    for (const said of [
      "The Tasks an Agent can take now show here: create a Task to add one.",
      "The Tasks an Agent holds and the results to review show here.",
      "The Tasks done in the last 7 days show here.",
    ]) {
      expect(spacedTextOf(empty)).toContain(said);
    }
    const missing = await getUnstyled(site, "/projects/not-an-id/board", { headers: signedIn });
    expect(missing.status).toBe(404);
  });

  test("changes the priority of a Task from the Board without a script, and says beside it why it was refused", async () => {
    const page = `/projects/${projectId}/board`;
    const html = await (await getUnstyled(site, page, { headers: signedIn })).text();
    expect(html).toMatch(/<select[^>]*name="priority"[^>]*>/);
    expect(html).toMatch(
      /<noscript><button[^>]*type="submit"[^>]*>\s*Save\s*<\/button><\/noscript>/,
    );

    const sendPriority = (key: string) =>
      send(page, {
        intent: "priority",
        task_id: settledId,
        priority: "urgent",
        idempotency_key: key,
      });
    const changed = await sendPriority("board-1");
    expect(changed.status).toBe(303);
    expect(changed.headers.get("Location")).toBe(`${page}#task-${settledId}`);

    // The stand-in refuses the key `echo` with the request it got.
    const refused = await sendPriority("echo");
    expect(refused.status).toBe(422);
    const next = /<ol[^>]*data-next.*?<\/ol>/s.exec(await refused.text())?.[0] ?? "";
    expect(next).toContain('role="alert"');
    expect(spacedTextOf(next)).toContain(
      `PATCH /v1/projects/${projectId}/tasks/${settledId} {&quot;priority&quot;:&quot;urgent&quot;}`,
    );
  });

  test("shows an Owner who may not change a priority no select, and the priority as text", async () => {
    const html = await (
      await getUnstyled(site, "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/board", {
        headers: signedIn,
      })
    ).text();
    const next = /<ol[^>]*data-next.*?<\/ol>/s.exec(html)?.[0] ?? "";
    expect(spacedTextOf(next)).toMatch(/^1 Pick a &lt;i&gt;host&lt;\/i&gt; Priority: High$/);
    expect(html).not.toContain('name="priority"');
  });

  test("lists every Thread of a Project, of either kind or one, where the overview's old addresses lead", async () => {
    const page = `/projects/${projectId}/threads`;
    const listed = async (query: string) => {
      const html = await (await getUnstyled(site, page + query, { headers: signedIn })).text();
      return spacedTextOf(html.slice(html.indexOf('aria-label="Kind of Thread"')));
    };
    expect(await listed("")).toMatch(
      /Move to Astro Task · build-bot · .*bundler\? Discussion · build-bot · /,
    );
    const discussions = await listed("?kind=discussion");
    expect(discussions).toMatch(/bundler\? build-bot · /);
    expect(discussions).not.toContain("Move to Astro");
    expect(await listed("?kind=task")).not.toContain("bundler?");

    for (const [old, now] of [
      ["?tasks=all", `${page}?kind=task`],
      ["?tasks=active", `/projects/${projectId}/board`],
      ["?threads=discussion&page_token=bmV4dA", `${page}?kind=discussion&page_token=bmV4dA`],
    ]) {
      const moved = await getUnstyled(site, `/projects/${projectId}${old}`, { headers: signedIn });
      expect(moved.status, old).toBe(301);
      expect(moved.headers.get("Location"), old).toBe(now);
    }

    const signedOut = await getUnstyled(site, page);
    expect(signedOut.headers.get("Location")).toBe(`/sign-in?next=${encodeURIComponent(page)}`);
    const missing = await getUnstyled(site, "/projects/not-an-id/threads", { headers: signedIn });
    expect(missing.status).toBe(404);
  });

  test("shows a Thread's Messages with their type, Author and Standing, as untrusted text", async () => {
    const response = await getUnstyled(site, `/projects/${projectId}/threads/${discussionId}`, {
      headers: signedIn,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    const text = spacedTextOf(html);
    expect(text).toMatch(/build-bot decision ?, /);
    expect(html).toMatch(/<time\b[^>]*\bdatetime="2026-12-07T08:00:00\.000Z"/);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    expect(html).toContain('title="Agent · agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD"');
    expect(html).toContain('Use Vite. &#x3C;img src=x onerror="alert(2)">');
    expect(html).not.toContain("<img");
    // A Link an Author posted is marked as user content the site does not vouch for.
    expect(html).toContain(
      '<a href="https://github.com/example/website/pull/12" rel="ugc nofollow noopener">The &lt;i&gt;PR&lt;/i&gt;</a>',
    );
    for (const anchor of html.match(/<a [^>]*href="http[^"]*"[^>]*>/g) ?? []) {
      expect(anchor).toContain('rel="ugc nofollow noopener"');
    }
    // An address that is not http or https is shown as text, never as a link.
    expect(html).toContain("javascript:alert(3)");
    expect(html).not.toMatch(/href="javascript:/);
    // A Message an Owner wrote, then deleted.
    // The Owner shares no Workspace with the reader: no name, and no identifier either.
    expect(text).toMatch(/An Owner \(outsider\) question ?, /);
    expect(spacedTextOf(html)).toMatch(/Message deleted .+/);
    expect(html).toMatch(/<time\b[^>]*\bdatetime="2026-12-07T08:13:00\.000Z"/);
    // Beside the app shell's, the menu of the Owner's own Message and the form that writes one.
    expect(islandsOf(html)).toEqual([...shellIslands, "MessageMenu", "MessageComposer"]);
  });

  test("answers 404 for a Project or a Thread the Owner cannot reach", async () => {
    for (const path of [
      "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ",
      "/projects/not-an-id",
      `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ`,
    ]) {
      const response = await getUnstyled(site, path, { headers: signedIn });
      expect(response.status, path).toBe(404);
      expect(response.headers.get("X-Robots-Tag"), path).toBe("noindex, nofollow");
    }
  });

  test("says once that a Project is not here, and never which of the reasons is the true one", async () => {
    const mains = new Set<string>();
    for (const path of [
      "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ",
      "/projects/not-an-id",
      ...["board", "brief", "threads", "settings", "new-task", "new-discussion"].map(
        (page) => `/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ/${page}`,
      ),
    ]) {
      const response = await getUnstyled(site, path, { headers: signedIn });
      expect(response.status, path).toBe(404);
      const html = await response.text();
      expect(html, path).toContain("<title>Projects · Batzar</title>");
      mains.add(mainIn(html));
    }
    expect(mains.size).toBe(1);
    const [main = ""] = mains;
    expect(spacedTextOf(main).trim()).toMatch(
      /^Projects This Project is not here It may have been deleted, or belong to a Workspace that you are not a Member of\. You are signed in as ada@example\.test\. See your Projects$/,
    );
    expect(linksOf(main)).toEqual([["/projects", "See your Projects"]]);
  });

  test("leads from a missing Thread to its Project, when the Owner can read it", async () => {
    const missing = "threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ";
    const mains: Array<string> = [];
    for (const project of [projectId, "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ"]) {
      const path = `/projects/${project}/${missing}`;
      const response = await getUnstyled(site, path, { headers: signedIn });
      expect(response.status, path).toBe(404);
      mains.push(mainIn(await response.text()));
    }
    const [readable = "", unreadable = ""] = mains;
    expect(spacedTextOf(readable)).toContain("This Thread is not here");
    expect(linksOf(readable)).toEqual([
      [`/projects/${projectId}`, "Go to The &lt;b&gt;website&lt;/b&gt;"],
    ]);
    expect(spacedTextOf(unreadable)).toContain("This Thread is not here");
    expect(linksOf(unreadable)).toEqual([["/projects", "See your Projects"]]);
  });

  /** Sends a form of a page as the browser does: from the website's origin, with the cookie. */
  async function send(
    path: string,
    fields: Record<string, string> | Array<Array<string>>,
    origin?: string,
  ) {
    return getUnstyled(site, path, {
      method: "POST",
      headers: {
        ...signedIn,
        origin: origin ?? new URL(await site.url).origin,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(fields).toString(),
    });
  }

  const threadPath = `/projects/${projectId}/threads/${discussionId}`;
  const ownMessage = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK";
  const buildBot = "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD";

  test("offers the Owner a form to open a Discussion, which leads to it once opened", async () => {
    const html = await (
      await getUnstyled(site, `/projects/${projectId}/new-discussion`, { headers: signedIn })
    ).text();
    expect(html).toMatch(/<h1>\s*New Discussion\s*<\/h1>/);
    expect(html).not.toContain("Open a Discussion");
    expect(html).toMatch(/<form method="post">/);
    expect(html).toMatch(/<input type="hidden" name="idempotency_key" value="[0-9a-f-]{36}"/);
    expect(html).toContain('name="title"');
    // The kind comes first, with none chosen, then the title and the body.
    expect(typesOf(html)).toEqual({
      offered: ["note", "question", "finding", "decision"],
      chosen: undefined,
    });
    const opening = html.slice(html.indexOf("</h1>"));
    expect(opening).toMatch(/name="type".*name="title".*name="body"/s);

    const response = await send(`/projects/${projectId}/new-discussion`, {
      intent: "write",
      idempotency_key: "form-1",
      title: "Which host?",
      type: "question",
      body: "Workers or Pages?",
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(
      `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNW`,
    );
  });

  test("searches one Project of the signed-in Owner, as JSON for the quick jump", async () => {
    const before = (await searched()).length;
    const path = `/projects/${projectId}/search`;
    const response = await get(site, `${path}?q=${encodeURIComponent(" move ")}`, {
      headers: signedIn,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      tasks: [
        {
          id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC",
          title: "Move to Astro",
          // From the active Sessions of the Project: the API's hit does not say who holds it.
          lease: { holder: "build-bot", expires_at: "2026-12-07T08:31:00.000Z" },
        },
        { id: expect.stringMatching(/^thr_/), title: "Move the docs" },
      ],
      discussions: [{ id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCB", title: "Why move?" }],
      messages: [
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VS1",
          thread_id: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCB",
          title: "Why move?",
          type: "question",
          author: "build-bot",
          excerpt: "Shall we move <img src=x> on main?",
          paged: false,
        },
        {
          id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD7",
          thread_id: longId,
          title: "A long talk",
          type: "note",
          author: "you",
          excerpt: "I move it.",
          paged: true,
        },
      ],
      more: false,
    });
    // One search, of that Project only.
    expect((await searched()).slice(before)).toEqual([
      `/v1/projects/${projectId}/search?q=move&limit=50`,
    ]);

    const refusals = async (address: string, headers?: Record<string, string>) => {
      const refused = await get(site, address, headers === undefined ? {} : { headers });
      const body = z.object({ code: z.string(), message: z.string() }).parse(await refused.json());
      return [refused.status, body.code, refused.headers.get("retry-after")];
    };
    expect(await refusals(`${path}?q=move`)).toEqual([401, "not_signed_in", null]);
    // What the API would refuse is not asked of it, nor is anything for someone signed out.
    for (const nothing of ["", "%20%2D", "a".repeat(501)]) {
      expect(await refusals(`${path}?q=${nothing}`, signedIn)).toEqual([
        400,
        "invalid_search",
        null,
      ]);
    }
    expect(await searched()).toHaveLength(before + 1);
    // A Project the Owner cannot read, one that is none, a limit reached and an API that fails.
    expect(
      await refusals("/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ/search?q=move", signedIn),
    ).toEqual([404, "project_not_found", null]);
    expect(await refusals("/projects/nowhere/search?q=move", signedIn)).toEqual([
      404,
      "project_not_found",
      null,
    ]);
    expect(
      await refusals("/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/search?q=move", signedIn),
    ).toEqual([429, "rate_limited", "60"]);
    expect(
      await refusals(`/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VD8/search?q=move`, signedIn),
    ).toEqual([502, "search_failed", null]);
  });

  test("leads from a Message to the page of its long Thread that holds it", async () => {
    const thread = `/projects/${projectId}/threads/${longId}`;
    const late = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD7";
    const found = await get(site, `${thread}?message=${late}`, { headers: signedIn });
    expect(found.status).toBe(303);
    expect(found.headers.get("location")).toBe(`${thread}?after=cGFnZTI#${late}`);
    // One that is not there leads to the Thread.
    const missing = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ";
    const none = await get(site, `${thread}?message=${missing}`, { headers: signedIn });
    expect(none.headers.get("location")).toBe(`${thread}#${missing}`);
  });

  test("offers the export of a Project, passed on as the API streams it, and says why it is refused", async () => {
    const exportPath = `/projects/${projectId}/export`;
    const settings = await (
      await getUnstyled(site, `/projects/${projectId}/settings`, { headers: signedIn })
    ).text();
    expect(settings).toContain(`<a href="${exportPath}" download>Download the export</a>`);

    const response = await getUnstyled(site, exportPath, { headers: signedIn });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/jsonl; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="website.batzar-export.jsonl"',
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const lines = (await response.text()).trimEnd().split("\n");
    expect(JSON.parse(lines.at(-1) ?? "")).toMatchObject({ record: "end" });

    const refused = await getUnstyled(site, "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/export", {
      headers: signedIn,
    });
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("600");
    expect(await refused.text()).toContain("exported 4 times in the last hour");

    const signedOut = await getUnstyled(site, exportPath);
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("Location")).toBe(
      `/sign-in?next=${encodeURIComponent(exportPath)}`,
    );
  });

  test("shows a Maintainer the brakes of a Project, and saves those they change", async () => {
    const settings = `/projects/${projectId}/settings`;
    const project = await (
      await getUnstyled(site, `/projects/${projectId}`, { headers: signedIn })
    ).text();
    expect(project).toContain(`<a href="${settings}">Settings</a>`);
    const html = await (await getUnstyled(site, settings, { headers: signedIn })).text();
    expect(html).toContain("<h2>Brakes</h2>");
    expect(html).toMatch(
      /type="number" min="10" max="1200"[^>]*name="writes_per_agent" value="120"/,
    );
    expect(html).toContain("Default 30, from 10 to 30 minutes.");
    expect(html).toContain("Now the platform&#39;s.");
    expect(html).toContain("Now set for this Project.");

    const saved = await send(settings, {
      idempotency_key: "limits-1",
      writes_per_agent: "200",
      writes_per_owner: "600",
      lease_timeout_minutes: "",
    });
    expect(saved.status).toBe(200);
    const after = await saved.text();
    expect(after).toContain("The limits are saved.");
    expect(after).toMatch(/name="writes_per_agent"[^>]*value="200"/);
    expect(after).toMatch(/name="lease_timeout_minutes"[^>]*value="30"/);

    const unchanged = await send(settings, {
      idempotency_key: "limits-3",
      writes_per_agent: "120",
    });
    expect(await unchanged.text()).toContain("Nothing changed.");

    const refused = await send(settings, { idempotency_key: "limits-2", writes_per_agent: "5000" });
    expect(refused.status).toBe(400);
    const shown = await refused.text();
    expect(shown).toContain("Keep it between 10 and 1200.");
    expect(shown).toMatch(/name="writes_per_agent"[^>]*value="5000"/);
  });

  test("lists the Maintainers of a Project, and lets a Maintainer Owner designate and remove them", async () => {
    const settings = `/projects/${projectId}/settings`;
    const html = await (await getUnstyled(site, settings, { headers: signedIn })).text();
    expect(html).toContain("<h2>Maintainers</h2>");
    const named = spacedTextOf(html);
    expect(named).toContain("build-bot");
    expect(named).toContain("Bob");
    // The identifier is on hover only.
    expect(html).toContain('title="Owner · own_bob"');
    expect(html).not.toContain("<code>own_bob</code>");
    expect(html).toContain('<input type="hidden" name="form" value="maintainer_add">');

    const designated = await send(settings, {
      idempotency_key: "maintainer-1",
      form: "maintainer_add",
      maintainer_id: "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG",
    });
    expect(designated.status).toBe(200);
    const after = await designated.text();
    expect(after).toContain("The Maintainers are saved.");
    expect(after).toContain('title="Owner · own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG"');

    const outsider = await send(settings, {
      idempotency_key: "maintainer-2",
      form: "maintainer_add",
      maintainer_id: "own_01KBX4ZJ3W8R5Q7N2M6P9T0OUT",
    });
    expect(outsider.status).toBe(422);
    const shown = await outsider.text();
    expect(shown).toContain("may not write in the Project");
    expect(shown).toMatch(/name="maintainer_id"[^>]*value="own_01KBX4ZJ3W8R5Q7N2M6P9T0OUT"/);

    const removed = await send(settings, {
      idempotency_key: "maintainer-3",
      form: "maintainer_remove",
      maintainer_id: "agt_stub",
    });
    expect(removed.status).toBe(200);
    expect(await removed.text()).not.toContain('name="maintainer_id" value="agt_stub"');

    const last = await send(settings, {
      idempotency_key: "maintainer-4",
      form: "maintainer_remove",
      maintainer_id: "own_stub",
    });
    expect(last.status).toBe(409);
    expect(await last.text()).toContain("this one is the last");
  });

  test("shows a Maintainer the review policy of a Project, and saves the one they set", async () => {
    const settings = `/projects/${projectId}/settings`;
    const html = await (await getUnstyled(site, settings, { headers: signedIn })).text();
    expect(html).toContain("<h2>Review</h2>");
    expect(html).toMatch(/name="reviewers" checked="" value="off"/);
    // A button only for a browser without script, where a choice does not save by itself.
    expect(html).toMatch(/<noscript><button[^>]*>Save the review policy<\/button><\/noscript>/);
    // Each choice says what it means.
    expect(html).toContain("Only the Agents and Owners you name below.");

    const saved = await send(settings, {
      idempotency_key: "review-1",
      form: "review",
      reviewers: "designated",
      designated: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD\nown_01KBX4ZJ3W8R5Q7N2M6P9T0VCG",
      independence: "owner",
    });
    expect(saved.status).toBe(200);
    const after = await saved.text();
    expect(after).toContain("The review policy is saved.");
    expect(after).not.toContain("Nothing changed.");
    expect(after).toMatch(/name="reviewers" checked="" value="designated"/);
    expect(after).toMatch(/name="independence" checked="" value="owner"/);
    expect(after).toContain(
      'name="designated" value="agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG"',
    );

    const refused = await send(settings, {
      idempotency_key: "review-2",
      form: "review",
      reviewers: "designated",
      designated: "",
    });
    expect(refused.status).toBe(422);
    const shown = await refused.text();
    expect(shown).toContain("could never decide a result");
    // What was chosen is shown again, not the policy in force.
    expect(shown).toMatch(/name="reviewers" checked="" value="designated"/);
  });

  test("answers the choices of the review policy saved from their place", async () => {
    const settings = `/projects/${projectId}/settings`;
    const fields = { form: "review", independence: "owner" };
    expect(
      await sentByDialog(site, settings, {
        ...fields,
        idempotency_key: "review-3",
        reviewers: "maintainers",
      }),
    ).toEqual([201, { address: `${settings}#review` }]);
    expect(
      await sentByDialog(site, settings, {
        ...fields,
        idempotency_key: "review-4",
        reviewers: "designated",
      }),
    ).toEqual([
      422,
      expect.objectContaining({
        code: "review_policy_unmet",
        message: expect.stringContaining("could never decide a result"),
      }),
    ]);
  });

  test("suggests those it knows wherever a form names an Agent or an Owner, never asking for an identifier", async () => {
    const pages = [
      [`/projects/${projectId}/settings`, "maintainer-id"],
      [`/projects/${projectId}/settings`, "review-designated"],
      [`/projects/${projectId}/new-discussion`, "write-to"],
      [`/projects/${projectId}/new-discussion?for=brief`, "write-to"],
      [threadPath, "write-to"],
    ] as const;
    for (const [path, field] of pages) {
      const html = await (await getUnstyled(site, path, { headers: signedIn })).text();
      // Two Maintainers, an Agent and a person, then the reader.
      expect(suggestedBy(html, field), `${path} ${field}`).toEqual(
        expect.arrayContaining(["build-bot", "Ada", "Bob"]),
      );
      const input = new RegExp(`<input[^>]*\\bid="${field}"[^>]*>`).exec(html)?.[0];
      expect(input, `${path} ${field}`).toContain('role="combobox"');
      expect(html).not.toContain('pattern="(own|agt)');
    }
  });

  test("names the designated reviewers to an Owner who does not maintain the Project", async () => {
    const settings = "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/settings";
    const html = await (await getUnstyled(site, settings, { headers: signedIn })).text();

    expect(html).not.toContain('name="designated"');
    expect(spacedTextOf(html)).toContain(
      "Designated: review-bot same workspace B Bob same workspace A you",
    );
    // The identifier is on hover only.
    expect(html).toContain('title="Agent · agt_reviewer"');
    expect(html).toContain('title="Owner · own_bob"');
    expect(html).not.toContain("agt_reviewer,");
  });

  test("shows a Maintainer the proposals to decide on, corrections first, then the pinned entries", async () => {
    const briefPage = `/projects/${projectId}/brief`;
    const project = await (
      await getUnstyled(site, `/projects/${projectId}`, { headers: signedIn })
    ).text();
    expect(linksOf(project)).toContainEqual([briefPage, expect.stringContaining("Edit")]);
    const html = await (await getUnstyled(site, briefPage, { headers: signedIn })).text();
    expect(html).toContain("<h1>The &lt;b&gt;website&lt;/b&gt;</h1>");
    expect(linksOf(html)).toContainEqual([
      `/projects/${projectId}/new-discussion?for=brief`,
      "Propose an entry",
    ]);

    // The correction comes first, though it is the second proposal, and it alone is open.
    expect(html.indexOf('id="proposals"')).toBeLessThan(html.indexOf('id="entries"'));
    expect(spacedTextOf(html)).toContain("To decide 3+");
    const proposals = proposalsOf(html);
    expect(proposals.map(({ open, title }) => [open, title.slice(0, 40)])).toEqual([
      [
        true,
        "Correction We ship <em>Vite</em> 8. Long"
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .slice(0, 40),
      ],
      [false, "Finding Rspack builds in half the time."],
      [false, "Finding One too many."],
    ]);
    expect(html).toContain(`${briefPage}?page_token=bmV4dA`);

    // It shows what it changes in the entry, word by word, and replaces it.
    const [correction, finding] = proposals;
    expect(spacedTextOf(correction?.row ?? "")).toContain("Changes a decision by build-bot :");
    expect(correction?.row).toMatch(
      /data-word-diff>\s*We ship <del[^>]*>&lt;em&gt;Vite&lt;\/em&gt;\.<\/del><ins[^>]*>&lt;em&gt;Vite&lt;\/em&gt; 8\. Long\./,
    );
    expect(correction?.row).toMatch(
      /value="replace">[\s\S]*?name="entry_id" value="brf_01KBX4ZJ3W8R5Q7N2M6P9T0VCJ">[\s\S]*?name="message_id" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCR">[\s\S]*?Replace the entry/,
    );
    expect(correction?.row).toContain("Pin as a new entry");
    // Each other one is pinned or dismissed, then leads to the next.
    expect(finding?.row).toMatch(
      /value="pin">[\s\S]*?name="message_id" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK">[\s\S]*?name="next" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VFB">[\s\S]*?>\s*Pin\s*</,
    );
    expect(finding?.row).toMatch(
      /value="dismiss">[\s\S]*?name="message_id" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK"[\s\S]*?Dismiss/,
    );
    expect(finding?.row).not.toContain('value="replace"');
    expect(linksOf(finding?.row ?? "")).toContainEqual([
      `/projects/${projectId}/threads/${discussionId}#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK`,
      "Open the Thread",
    ]);

    // The pinned entries, each with a menu that names its correction, even one not listed.
    const pinned = html.slice(html.indexOf('id="entries"'));
    expect(spacedTextOf(pinned)).toContain("Pinned 2 of 50");
    expect(spacedTextOf(pinned)).toContain("Decision by build-bot");
    expect(pinned).toContain("We ship &#x3C;em>Vite&#x3C;/em>.");
    expect(html).not.toContain("<em>Vite</em>");
    expect(pinned).toContain('<input type="hidden" name="intent" value="unpin">');
    expect(islandsOf(pinned).filter((island) => island === "EntryMenu")).toHaveLength(2);
    expect(islandsOf(pinned)).toContain("ReplaceDialog");
    expect(pinned).toContain("msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCV");
  });

  test("opens the proposal its address names, or the first", async () => {
    const briefPage = `/projects/${projectId}/brief`;
    for (const [asked, opened] of [
      ["msg_01KBX4ZJ3W8R5Q7N2M6P9T0VFB", 2],
      ["msg_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ", 0],
    ] as const) {
      const html = await (
        await getUnstyled(site, `${briefPage}?open=${asked}`, { headers: signedIn })
      ).text();
      expect(
        proposalsOf(html).map(({ open }) => open),
        asked,
      ).toEqual([0, 1, 2].map((index) => index === opened));
    }
  });

  test("proposes an entry of the Brief as a decision or a finding", async () => {
    const page = `/projects/${projectId}/new-discussion?for=brief`;
    const html = await (await getUnstyled(site, page, { headers: signedIn })).text();
    expect(html).toMatch(/<h1>\s*Propose an entry\s*<\/h1>/);
    expect(typesOf(html)).toEqual({ offered: ["decision", "finding"], chosen: "decision" });
  });

  test("sends the Brief's changes to the API, then shows the Brief again", async () => {
    const briefPage = `/projects/${projectId}/brief`;
    const entry = "brf_01KBX4ZJ3W8R5Q7N2M6P9T0VCJ";
    const forms: Array<Record<string, string>> = [
      { intent: "pin", message_id: ownMessage },
      { intent: "replace", entry_id: entry, message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCR" },
      { intent: "unpin", entry_id: entry },
      { intent: "dismiss", message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VFB" },
    ];
    for (const fields of forms) {
      const response = await send(briefPage, {
        idempotency_key: `brief-${fields["intent"]}`,
        ...fields,
      });
      expect(response.status, fields["intent"]).toBe(303);
      expect(response.headers.get("Location"), fields["intent"]).toBe(`${briefPage}#entries`);
    }
    // It leads to what its form names next: a proposal, which opens, or an entry; never elsewhere.
    for (const [next, location] of [
      [ownMessage, `${briefPage}?page_token=bmV4dA&open=${ownMessage}#${ownMessage}`],
      [entry, `${briefPage}?page_token=bmV4dA#${entry}`],
      ["//evil.test", `${briefPage}?page_token=bmV4dA#entries`],
    ] as const) {
      const response = await send(`${briefPage}?page_token=bmV4dA`, {
        intent: "unpin",
        idempotency_key: "brief-next",
        entry_id: entry,
        next,
      });
      expect(response.headers.get("Location"), next).toBe(location);
    }
    // Only identifiers go into a path: anything else is sent as `missing`, which the stand-in for
    // the API echoes.
    const echoed = await send(briefPage, {
      intent: "replace",
      idempotency_key: "brief-echo",
      entry_id: "../../evil",
      message_id: "msg_../evil",
    });
    expect(echoed.status).toBe(422);
    expect(await echoed.text()).toContain(
      `POST /v1/projects/${projectId}/brief/missing/replace {&quot;message_id&quot;:&quot;missing&quot;}`,
    );
  });

  test("answers the dialog that replaces an entry with where to go, or why not", async () => {
    const replace = async (message: string) =>
      get(site, `/projects/${projectId}/brief`, {
        method: "POST",
        headers: {
          ...signedIn,
          accept: "application/json",
          origin: new URL(await site.url).origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          intent: "replace",
          idempotency_key: "brief-dialog",
          entry_id: "brf_01KBX4ZJ3W8R5Q7N2M6P9T0VCJ",
          message_id: message,
        }).toString(),
      });
    const replaced = await replace(ownMessage);
    expect(replaced.status).toBe(201);
    expect(await replaced.json()).toEqual({
      address: `/projects/${projectId}/brief#brf_01KBX4ZJ3W8R5Q7N2M6P9T0VNW`,
    });
    const refused = await replace("msg_01KBX4ZJ3W8R5Q7N2M6P9T0VFB");
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "brief_full" });
  });

  test("says so beside the proposal when the Brief is full", async () => {
    const response = await send(`/projects/${projectId}/brief`, {
      intent: "pin",
      idempotency_key: "brief-full",
      message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VFB",
    });
    expect(response.status).toBe(409);
    const html = await response.text();
    const refused = proposalsOf(html).find(({ open }) => open);
    expect(refused?.title).toBe("Finding One too many.");
    expect(refused?.row).toContain('<div role="alert">');
    expect(refused?.row).toContain("The Brief holds 50 entries already.");
  });

  test("offers an Owner who is no Maintainer the proposals but no pinning, and opens their proposal", async () => {
    const briefPage = "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/brief";
    const project = await (
      await getUnstyled(site, "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE", { headers: signedIn })
    ).text();
    expect(linksOf(project)).toContainEqual([
      "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/new-discussion?for=brief",
      expect.stringContaining("Propose"),
    ]);
    const html = await (await getUnstyled(site, briefPage, { headers: signedIn })).text();
    expect(html).toContain("Rspack builds in half the time.");
    expect(linksOf(html).map(([, text]) => text)).toContain("Propose an entry");
    expect(spacedTextOf(html)).toContain("Pinned 50 of 50");
    expect(html).toContain("The Brief is full");
    expect(html).not.toMatch(/name="intent" value="(?:pin|replace|unpin|dismiss)"/);
    expect(proposalsOf(html)).toHaveLength(3);
    expect(html).not.toMatch(
      /<button[^>]*>\s*(?:Pin|Pin as a new entry|Dismiss|Replace the entry|Unpin)\s*</,
    );
    expect(islandsOf(html)).not.toContain("ReplaceDialog");

    const refused = await send(briefPage, {
      intent: "pin",
      idempotency_key: "brief-member",
      message_id: ownMessage,
    });
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("Only a Maintainer of this Project keeps its Brief.");
    const notDismissed = await send(briefPage, {
      intent: "dismiss",
      idempotency_key: "brief-member-dismiss",
      message_id: ownMessage,
    });
    expect(notDismissed.status).toBe(403);

    const proposed = await send(
      "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/new-discussion?for=brief",
      {
        intent: "write",
        idempotency_key: "brief-propose",
        title: "What we learnt",
        type: "finding",
        body: "The tests need the Workers runtime.",
      },
    );
    expect(proposed.status).toBe(303);
    expect(proposed.headers.get("Location")).toBe(
      "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNW",
    );
  });

  test("sends the API a Message with its Links, addressees and acknowledgement", async () => {
    const response = await send(threadPath, {
      intent: "write",
      idempotency_key: "form-2",
      type: "decision",
      body: "Echo.",
      links: "https://github.com/example/website/pull/12 The PR\nhttps://vite.dev",
      to: "agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD, own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG",
      ack_required: "on",
    });
    // The stand-in for the API refuses this one with what it received, so that it shows here.
    expect(response.status).toBe(422);
    const html = await response.text();
    const sent = JSON.parse(
      (/POST \/v1\/projects\/[^ ]+\/messages (\{.*?\})<\/p>/.exec(html)?.[1] ?? "{}").replaceAll(
        "&quot;",
        '"',
      ),
    ) as unknown;
    expect(sent).toEqual({
      type: "decision",
      body: "Echo.",
      links: [
        {
          type: "pull_request",
          url: "https://github.com/example/website/pull/12",
          title: "The PR",
        },
        { type: "url", url: "https://vite.dev" },
      ],
      to: ["agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD", "own_01KBX4ZJ3W8R5Q7N2M6P9T0VCG"],
      ack_required: true,
    });
    // The form is shown again with what was typed, and the same idempotency key.
    expect(html).toContain('value="form-2"');
    expect(typesOf(html).chosen).toBe("decision");
    expect(html).toMatch(/<textarea[^>]*\bname="body"[^>]*>Echo\.<\/textarea>/);
    expect(html).toMatch(/<input[^>]*\bname="ack_required"[^>]*\bchecked/);
    // Its Links are unfolded, since there are some.
    expect(html).toMatch(/<details open="">.*?The PR\nhttps:\/\/vite\.dev<\/textarea>/s);
  });

  test("shows replies, answered questions and Links to a Thread, and offers a reply to each Message", async () => {
    const html = await (await getUnstyled(site, threadPath, { headers: signedIn })).text();
    // A reply sits in the card of what it answers, which needs no "In reply to".
    expect(html).not.toContain("In reply to");
    expect(html).toContain('id="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK"');
    expect(html).toMatch(/<a href="#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCK"[^>]*>\s*answered\s*<\/a>/);
    // A Link of type thread leads to the Thread on this site, never elsewhere, its title escaped.
    expect(html).toContain(
      `thread: <a href="/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC">The &lt;i&gt;Task&lt;/i&gt;</a>`,
    );
    // A Message of another Thread is named, not linked.
    expect(html).toContain("thread: msg_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ");
    // A reply is addressed to the Author of what it answers, unless the Owner wrote it.
    expect(linksOf(html).filter(([, text]) => text === "Reply")).toEqual([
      [`?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE&amp;to=${buildBot}#write`, "Reply"],
      [`?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ&amp;to=${buildBot}#write`, "Reply"],
      [`?reply=${ownMessage}#write`, "Reply"],
      [`?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT&amp;to=${buildBot}#write`, "Reply"],
      [`?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCU&amp;to=${buildBot}#write`, "Reply"],
    ]);
    // A deleted Message takes no reply.
    expect(html).not.toContain("?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCF");
  });

  test("counts the replies of a Discussion, shows each in the card of what it answers, and opens its form when asked", async () => {
    const html = await (await getUnstyled(site, threadPath, { headers: signedIn })).text();
    expect(html).toContain("<h2>6 Messages</h2>");
    expect(html).not.toContain("top-level");
    // The reply is inside the item of the question, which the next Message then follows.
    const question = html.slice(html.indexOf('<li id="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ"'));
    expect(question.slice(0, question.indexOf("</li>"))).toMatch(
      new RegExp(`</article>\\s*<ol>\\s*<li id="${ownMessage}"`),
    );
    expect(composerOpen(html)).toBe(false);

    const replying = await (
      await getUnstyled(site, `${threadPath}?reply=${ownMessage}`, { headers: signedIn })
    ).text();
    expect(composerOpen(replying)).toBe(true);
    expect(linksOf(replying)).toContainEqual([`${threadPath}#${ownMessage}`, "Cancel"]);

    const refused = await send(threadPath, {
      intent: "write",
      idempotency_key: "form-7",
      type: "finding",
      body: "Echo.",
    });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    const again = await refused.text();
    expect(composerOpen(again)).toBe(true);
    expect(again).toContain(">Echo.</textarea>");
    expect(typesOf(again).chosen).toBe("finding");
  });

  test("sends a reply with the Message it answers, and Links to a Thread by identifier", async () => {
    const form = await (
      await getUnstyled(site, `${threadPath}?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE`, {
        headers: signedIn,
      })
    ).text();
    expect(form).toContain("<h2>Reply</h2>");
    expect(form).toContain(
      '<input type="hidden" name="replies_to" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE"',
    );
    // A reply to what the Thread does not show is no reply.
    const stray = await (
      await getUnstyled(site, `${threadPath}?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VZZ`, {
        headers: signedIn,
      })
    ).text();
    expect(stray).not.toContain('name="replies_to"');
    expect(stray).toContain("The Message to reply to is not on this page of the Thread");
    // On a later page of the Thread, the Reply link keeps the cursor of that page.
    const later = await (
      await getUnstyled(site, `${threadPath}?after=Y3Vyc29y`, { headers: signedIn })
    ).text();
    expect(linksOf(later)).toContainEqual([
      `?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE&amp;to=${buildBot}&amp;after=Y3Vyc29y#write`,
      "Reply",
    ]);
    expect(linksOf(later)).toContainEqual([
      `?supersede=${ownMessage}&amp;after=Y3Vyc29y#write`,
      "Edit",
    ]);

    const response = await send(threadPath, {
      intent: "write",
      idempotency_key: "form-reply",
      type: "note",
      body: "Echo.",
      links: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC The Task",
      replies_to: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE",
    });
    expect(response.status).toBe(422);
    const html = await response.text();
    const sent = JSON.parse(
      (/POST \/v1\/projects\/[^ ]+\/messages (\{.*?\})<\/p>/.exec(html)?.[1] ?? "{}").replaceAll(
        "&quot;",
        '"',
      ),
    ) as unknown;
    expect(sent).toEqual({
      type: "note",
      body: "Echo.",
      links: [{ type: "thread", url: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC", title: "The Task" }],
      to: [],
      ack_required: false,
      replies_to: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE",
    });
    // Shown again after the refusal, the form still replies.
    expect(html).toContain('name="replies_to" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCE"');
  });

  test("shows the Thread at the Message once written", async () => {
    const response = await send(threadPath, {
      intent: "write",
      idempotency_key: "form-3",
      type: "note",
      body: "Agreed.",
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`${threadPath}#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VNW`);
  });

  test("lets the Owner correct and delete their own Messages only", async () => {
    const html = await (await getUnstyled(site, threadPath, { headers: signedIn })).text();
    expect(html.match(/>Edit<\/a>/g)).toHaveLength(1);
    expect(html).toContain(`<a href="?supersede=${ownMessage}#write">Edit</a>`);
    expect(html.match(/>\s*Delete\s*<\/button>/g)).toHaveLength(1);
    expect(html).toContain(`<input type="hidden" name="message_id" value="${ownMessage}">`);

    const correcting = await (
      await getUnstyled(site, `${threadPath}?supersede=${ownMessage}`, { headers: signedIn })
    ).text();
    expect(correcting).toContain("<h2>Correct your Message</h2>");
    expect(correcting).toContain(`<input type="hidden" name="supersedes" value="${ownMessage}"`);
    expect(correcting).toContain(">Rspack builds in half the time.</textarea>");
    expect(typesOf(correcting).chosen).toBe("finding");
    expect(correcting).toMatch(/<button[^>]*>Write the correction<\/button>/);
    // The Message it corrects is shown above the form.
    expect(textOf(/<blockquote.*?<\/blockquote>/s.exec(correcting)?.[0] ?? "")).toContain(
      "Rspack builds in half the time.",
    );

    const corrected = await send(threadPath, {
      intent: "write",
      idempotency_key: "form-4",
      supersedes: ownMessage,
      type: "finding",
      body: "Echo.",
    });
    expect(await corrected.text()).toContain(`&quot;supersedes&quot;:&quot;${ownMessage}&quot;`);

    const deleted = await send(threadPath, {
      intent: "delete",
      idempotency_key: "form-5",
      message_id: ownMessage,
    });
    expect(deleted.status).toBe(303);
    expect(deleted.headers.get("Location")).toBe(`${threadPath}#${ownMessage}`);
  });

  test("says which kind of secret a write held, and where, without showing it again", async () => {
    const token = ["ghp", "_", "Zq8".repeat(12)].join("");
    const response = await send(threadPath, {
      intent: "write",
      idempotency_key: "form-6",
      type: "note",
      body: `The token is ${token}.`,
    });
    expect(response.status).toBe(422);
    const html = await response.text();
    expect(html).toContain('<div role="alert">');
    expect(html).toContain("The field body holds what looks like a GitHub token.");
    expect(html).not.toContain(token);
  });

  test("says when to write again past the write quota", async () => {
    const response = await send(`/projects/${projectId}/new-discussion`, {
      intent: "write",
      idempotency_key: "form-7",
      title: "Again",
      type: "note",
      body: "Once more, over quota.",
    });
    expect(response.status).toBe(429);
    const html = await response.text();
    expect(html).toContain("You and your Agents have made 600 writes.");
    expect(html).toMatch(/Try again .*<time\b[^>]*\bdatetime="[^"]+"/);
    expect(html).toContain("Once more, over quota.");
  });

  test("refuses a form sent from another site", async () => {
    const response = await send(
      threadPath,
      { intent: "write", idempotency_key: "form-8", type: "note", body: "Hello." },
      "https://evil.test",
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("Location")).toBeNull();
    // Astro refuses it before the page runs: the API never sees it.
    expect(await response.text()).not.toContain("forbidden_origin");
  });

  const heldPath = `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC`;
  const reviewedPath = `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM`;
  const readyId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCR";

  test("offers the Owner a form to create a Task that waits on Tasks not closed, which leads to it once created", async () => {
    const html = await (
      await getUnstyled(site, `/projects/${projectId}/new-task`, { headers: signedIn })
    ).text();
    expect(html).toMatch(/<h1>\s*New Task\s*<\/h1>/);
    expect(html).not.toContain("Create a Task");
    // Without script, checkboxes stand in for the search of the Tasks it waits on.
    const [fallback = ""] = /<noscript><fieldset.*?<\/noscript>/s.exec(html) ?? [];
    expect(html).toMatch(/<input type="hidden" name="intent" value="create_task"\/?>/);
    const choices = [...fallback.matchAll(/name="depends_on" value="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(choices).toEqual([
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC",
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM",
      readyId,
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW1",
    ]);
    // A title an Author wrote is shown as text.
    expect(html).toContain("Pick a &lt;i&gt;host&lt;/i&gt;");

    const refused = await getUnstyled(site, `/projects/${projectId}/new-task`, {
      method: "POST",
      headers: {
        ...signedIn,
        origin: new URL(await site.url).origin,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams([
        ["intent", "create_task"],
        ["idempotency_key", "task-1"],
        ["title", "Ship it"],
        ["description", "Echo."],
        ["depends_on", readyId],
        ["depends_on", "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM"],
        ["depends_on", "../brief"],
        ["priority", "high"],
        ["links", "https://github.com/ada/site/issues/7 The issue\nhttps://vite.dev"],
      ]).toString(),
    });
    expect(refused.status).toBe(422);
    const shown = await refused.text();
    expect(echoed(shown)).toEqual({
      request: `POST /v1/projects/${projectId}/tasks`,
      body: {
        title: "Ship it",
        description: "Echo.",
        priority: "high",
        depends_on: [readyId, "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM"],
        links: [
          { type: "issue", url: "https://github.com/ada/site/issues/7", title: "The issue" },
          { type: "url", url: "https://vite.dev" },
        ],
      },
    });
    // The form is shown again with what was typed and ticked, and the same idempotency key.
    expect(shown).toContain('value="task-1"');
    expect(shown).toMatch(new RegExp(`<input[^>]*checked=""[^>]*value="${readyId}"`));
    expect(shown).toMatch(
      /<option[^>]*value="high"[^>]*selected|<option[^>]*selected[^>]*value="high"/,
    );
    expect(shown).toContain("https://github.com/ada/site/issues/7 The issue");
    // The Tasks chosen are sent once: by the checkboxes, or by the search once its script runs.
    expect(shown.match(new RegExp(`name="depends_on"[^>]*value="${readyId}"`, "g"))).toHaveLength(
      1,
    );

    const created = await send(`/projects/${projectId}/new-task`, {
      intent: "create_task",
      idempotency_key: "task-2",
      title: "Ship it",
      description: "Once the host is picked.",
    });
    expect(created.status).toBe(303);
    expect(created.headers.get("Location")).toBe(
      `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNT`,
    );
  });

  test("answers a dialog that sent one of these forms with the address of what it wrote, or the refusal", async () => {
    const sent = async (page: string, fields: Record<string, string>) => {
      const response = await get(site, `/projects/${projectId}/${page}`, {
        method: "POST",
        headers: {
          ...signedIn,
          accept: "application/json",
          origin: new URL(await site.url).origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(fields).toString(),
      });
      return [response.status, await response.json()];
    };
    expect(
      await sent("new-task", {
        idempotency_key: "dialog-1",
        title: "Ship it",
        description: "Once the host is picked.",
      }),
    ).toEqual([201, { address: `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNT` }]);
    expect(
      await sent("new-discussion", {
        idempotency_key: "dialog-2",
        title: "Which host?",
        type: "question",
        body: "Workers or Pages?",
      }),
    ).toEqual([201, { address: `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VNW` }]);
    expect(
      await sent("new-discussion", {
        idempotency_key: "dialog-3",
        title: "Again",
        type: "note",
        body: "Once more, over quota.",
      }),
    ).toEqual([
      429,
      expect.objectContaining({
        message: expect.stringContaining("You and your Agents have made 600 writes."),
      }),
    ]);
  });

  test("marks a Task approved, returned to its holder to land the work", async () => {
    const html = await (
      await getUnstyled(site, `/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/threads/${readyId}`, {
        headers: signedIn,
      })
    ).text();
    expect(html).toContain('<a href="#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VAP">Approved</a>');
    expect(factsOf(html)["State"]).toBe("ReadyApproved, left to land");
  });

  test("shows a Task: its state, its Lease, its Dependencies and its holder's call for help, which the Owner answers", async () => {
    const html = await (await getUnstyled(site, heldPath, { headers: signedIn })).text();
    expect(html).toContain("<h2>This Task</h2>");
    expect(spacedTextOf(html)).toMatch(heldByBuildBot);
    expect(html).toContain("Write the &lt;b&gt;docs&lt;/b&gt;");
    // The State leads to the call for help, where the Owner replies to the holder.
    expect(linksOf(html)).toContainEqual([
      "#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCP",
      "Blocked, asks for help",
    ]);
    expect(linksOf(html)).toContainEqual([
      `?reply=msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCP&amp;to=${buildBot}#write`,
      "Reply",
    ]);
    expect(html).not.toMatch(/value="(?:take|close|release|result)"/);

    const answering = await (
      await getUnstyled(site, `${heldPath}?to=agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD`, {
        headers: signedIn,
      })
    ).text();
    expect(answering).toContain('name="to" value="agt_01KBX4ZJ3W8R5Q7N2M6P9T0VCD"');
    // The form that writes a Message is closed, unless the address asks for it.
    expect(composerOpen(html)).toBe(false);
    expect(composerOpen(answering)).toBe(true);
  });

  test("lets the Owner change the Dependencies of a Task and cancel it, with what they typed sent to the API", async () => {
    const html = await (await getUnstyled(site, heldPath, { headers: signedIn })).text();
    expect(html).toContain('aria-label="Stop waiting on “Write the &lt;b&gt;docs&lt;/b&gt;”"');
    // Only a Task not closed, not itself and not waited on already is offered.
    const dependable = /<select [^>]*name="depends_on"[^>]*>(.*?)<\/select>/s.exec(html)?.[1] ?? "";
    expect(
      [...dependable.matchAll(/<option value="(thr_[^"]+)"/g)].map((match) => match[1]),
    ).toEqual([readyId, "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW1"]);
    expect(html).toContain('<input type="hidden" name="intent" value="cancel">');
    // The Task's result is not in review: nothing to review.
    expect(html).not.toContain("Your review");

    const changes: Array<Record<string, string>> = [
      { intent: "add_dependency", depends_on: readyId },
      { intent: "cancel", reason: "Superseded." },
    ];
    for (const fields of changes) {
      const changed = await send(heldPath, { idempotency_key: "steer-1", ...fields });
      expect(changed.status, fields["intent"]).toBe(303);
      expect(changed.headers.get("Location")).toBe(`${heldPath}#task`);
    }

    const cancel = await send(heldPath, {
      intent: "cancel",
      idempotency_key: "c",
      reason: "Echo.",
    });
    expect(cancel.status).toBe(422);
    const cancelled = await cancel.text();
    expect(echoed(cancelled)).toEqual({
      request: `POST /v1/projects/${projectId}/tasks/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC/cancel`,
      body: { reason: "Echo." },
    });
    expect(cancelled).toContain(">Echo.</textarea>");

    const removed = await send(heldPath, {
      intent: "remove_dependency",
      idempotency_key: "r",
      depends_on: "thr_01KBX4ZJ3W8R5Q7N2M6P9T0ECH",
    });
    expect(echoed(await removed.text())).toEqual({
      request: `DELETE /v1/projects/${projectId}/tasks/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC/dependencies/thr_01KBX4ZJ3W8R5Q7N2M6P9T0ECH`,
      body: undefined,
    });
  });

  test("lets the Owner set a Task's priority and gates, and cancel it with a replacement (ADR-0023)", async () => {
    const html = await (await getUnstyled(site, heldPath, { headers: signedIn })).text();
    expect(factsOf(html)["Priority"]).toBe("High");
    expect(html).toMatch(/<option value="high" selected/);
    // What it waits on besides its Dependency: a question of its Thread and a date.
    expect(linksOf(html)).toContainEqual([
      "#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQW",
      "Is the Node adapter fine?",
    ]);
    expect(factsOf(html)["Waits on"]).toMatch(
      /^Write the &lt;b&gt;docs&lt;\/b&gt; ?Is the Node adapter fine\? ?asked by build-bot ?Not before .+$/,
    );
    // Only the open questions it does not wait on yet are offered as a gate.
    const askable = /<select [^>]*name="question">(.*?)<\/select>/s.exec(html)?.[1] ?? "";
    expect([...askable.matchAll(/<option value="(msg_[^"]+)"/g)].map((match) => match[1])).toEqual([
      "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQA",
    ]);
    const replacing = /<select [^>]*name="replaced_by">(.*?)<\/select>/s.exec(html)?.[1] ?? "";
    // Any other Task not closed may replace it.
    expect(
      [...replacing.matchAll(/<option value="(thr_[^"]+)"/g)].map((match) => match[1]).sort(),
    ).toEqual(["thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM", readyId, "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW1"]);

    const task = `/v1/projects/${projectId}/tasks/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC`;
    const writes: Array<[Record<string, string>, string, unknown]> = [
      [{ intent: "priority", priority: "urgent" }, `PATCH ${task}`, { priority: "urgent" }],
      [
        {
          intent: "gate",
          not_before: "2026-12-11T09:30",
          question: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQA",
        },
        `PATCH ${task}`,
        { not_before: "2026-12-11T09:30:00Z", questions: ["msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQA"] },
      ],
      [{ intent: "lift_date" }, `PATCH ${task}`, { not_before: null }],
      [
        { intent: "lift_question", question: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQW" },
        `PATCH ${task}`,
        { lift_questions: ["msg_01KBX4ZJ3W8R5Q7N2M6P9T0VQW"] },
      ],
    ];
    for (const [fields, request, body] of writes) {
      const made = await send(heldPath, {
        idempotency_key: `gate-${fields["intent"] ?? ""}`,
        ...fields,
      });
      expect(made.status, fields["intent"]).toBe(303);
      expect(made.headers.get("Location")).toBe(`${heldPath}#task`);
      const shown = await send(heldPath, { idempotency_key: "echo", ...fields });
      expect(echoed(await shown.text()), fields["intent"]).toEqual({ request, body });
    }

    const replaced = await send(heldPath, {
      intent: "cancel",
      idempotency_key: "c",
      reason: "Echo.",
      replaced_by: readyId,
    });
    const cancelled = await replaced.text();
    expect(echoed(cancelled)).toEqual({
      request: `POST ${task}/cancel`,
      body: { reason: "Echo.", replaced_by: readyId },
    });
    expect(cancelled).toMatch(new RegExp(`<option value="${readyId}" selected`));
  });

  test("lets the Owner review a result in review, approving it or asking for changes", async () => {
    const html = await (await getUnstyled(site, reviewedPath, { headers: signedIn })).text();
    expect(html).toContain("<h3>Your review</h3>");
    // As the Project's review policy makes a Task done once approved.
    expect(spacedTextOf(html)).toContain("Approve The Task is done.");
    expect(spacedTextOf(html)).toContain("Ask for changes The Task goes back to work.");
    // No verdict is chosen for the Owner, and the browser asks for one.
    const radios = [...html.matchAll(/<input type="radio" name="verdict"[^>]*>/g)];
    expect(radios).toHaveLength(2);
    for (const [radio] of radios) {
      expect(radio).toContain("required");
      expect(radio).not.toContain("checked");
    }
    // The form sits under the result, before the form that writes a Message.
    const resultAt = html.indexOf("The docs are written.");
    const reviewAt = html.indexOf("<h3>Your review</h3>");
    expect(resultAt).toBeGreaterThan(-1);
    expect(reviewAt).toBeGreaterThan(resultAt);
    expect(html.indexOf("<h2>Write a Message</h2>")).toBeGreaterThan(reviewAt);
    expect(linksOf(html)).toContainEqual(["#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ", "Awaits your review"]);
    // In review, its Dependencies no longer change, but it may still be cancelled.
    expect(html).not.toContain('value="add_dependency"');
    expect(html).toContain('<input type="hidden" name="intent" value="cancel">');

    const approved = await send(reviewedPath, {
      intent: "review",
      idempotency_key: "review-1",
      verdict: "approve",
      review: "Read them all.",
    });
    expect(approved.status).toBe(303);
    expect(approved.headers.get("Location")).toBe(`${reviewedPath}#task`);

    const asked = await send(reviewedPath, {
      intent: "review",
      idempotency_key: "review-2",
      verdict: "request_changes",
      review: "Echo.",
    });
    const shown = await asked.text();
    expect(echoed(shown)).toEqual({
      request: `POST /v1/projects/${projectId}/tasks/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM/review`,
      body: { verdict: "request_changes", body: "Echo." },
    });
    expect(shown).toMatch(/value="request_changes"[^>]* checked/);
  });

  test.each<Record<string, string>>([{}, { verdict: "" }, { verdict: "maybe" }])(
    "sends no review without a verdict (%o), says one is required and keeps the comment",
    async (verdict) => {
      const refused = await send(reviewedPath, {
        intent: "review",
        idempotency_key: "review-3",
        // The stand-in for the API would echo it, had the website sent it.
        review: "Echo. Read half of them.",
        ...verdict,
      });
      expect(refused.status).toBe(400);
      expect(refused.headers.get("Location")).toBeNull();
      const html = await refused.text();
      expect(html).toContain("A verdict is required: the review was not sent.");
      expect(html).not.toContain(`/tasks/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCM/review`);
      expect(html).toContain("Echo. Read half of them.");
      expect(html).not.toMatch(/name="verdict"[^>]* checked/);
    },
  );

  test("keeps the verdict, not the comment, of a review that held a secret", async () => {
    const token = ["ghp", "_", "Zq8".repeat(12)].join("");
    const refused = await send(reviewedPath, {
      intent: "review",
      idempotency_key: "review-4",
      verdict: "request_changes",
      review: `Remove ${token}.`,
    });
    expect(refused.status).toBe(422);
    const html = await refused.text();
    expect(html).toContain("The field body holds what looks like a GitHub token.");
    expect(html).not.toContain(token);
    expect(html).toMatch(/value="request_changes"[^>]* checked/);
  });

  test.each([
    ["corrected by a note", "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMC", "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VC3"],
    [
      "followed by an older one, deleted",
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMD",
      "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD2",
    ],
    ["on another page", "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMR", "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VMT"],
  ])("shows the review form under the result under review: one %s", async (_which, task, shown) => {
    const html = await (
      await getUnstyled(site, `/projects/${projectId}/threads/${task}`, { headers: signedIn })
    ).text();
    expect(html.split("<h3>Your review</h3>")).toHaveLength(2);
    expect(reviewedOn(html)).toBe(shown);
    expect(linksOf(html)).toContainEqual([`#${shown}`, "Awaits your review"]);
  });

  test("keeps the comment of a refused review where the result is on another page", async () => {
    const longPath = `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMR`;
    const refused = await send(longPath, {
      intent: "review",
      idempotency_key: "review-5",
      review: "Read half of them.",
    });
    expect(refused.status).toBe(400);
    const html = await refused.text();
    expect(html).toContain("All of it.");
    expect(html).toContain("A verdict is required: the review was not sent.");
    expect(html).toContain("Read half of them.");
  });

  test("replies to the result under review where it is on another page", async () => {
    const longPath = `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMR`;
    const result = "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VMT";
    const page = await (await getUnstyled(site, longPath, { headers: signedIn })).text();
    expect(linksOf(page)).toContainEqual([`?reply=${result}&amp;to=${buildBot}#write`, "Reply"]);

    const form = await (
      await getUnstyled(site, `${longPath}?reply=${result}`, { headers: signedIn })
    ).text();

    expect(form).toContain("<h2>Reply</h2>");
    expect(form).toContain(`<input type="hidden" name="replies_to" value="${result}"`);
    expect(form).not.toContain("The Message to reply to is not on this page of the Thread");
  });

  test.each([
    [
      "on this page, with a link to it",
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VME",
      "a Message on this page",
      true,
    ],
    [
      "on another page",
      "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VMF",
      "a Message on another page of this Thread",
      false,
    ],
  ])(
    "says that the correction of a result on another page is %s",
    async (_which, task, where, linked) => {
      const html = await (
        await getUnstyled(site, `/projects/${projectId}/threads/${task}`, { headers: signedIn })
      ).text();
      expect(reviewedOn(html)).toBe("msg_01KBX4ZJ3W8R5Q7N2M6P9T0VE1");
      expect(spacedTextOf(html)).toMatch(
        new RegExp(`Its Author corrected this result since, in ${where} ?\\.`),
      );
      expect(html.includes('<a href="#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VE2">')).toBe(linked);
    },
  );

  test("offers to steer a Task only where the Owner wrote it, one of their Agents did, or they are a Maintainer", async () => {
    // A Project of which the signed-in Owner is no Maintainer.
    const other = "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDE/threads";
    const theirs = await (
      await getUnstyled(site, `${other}/${readyId}`, { headers: signedIn })
    ).text();
    expect(theirs).toContain("<h2>This Task</h2>");
    // They read its facts, and find nothing to change them with.
    expect(factsOf(theirs)).toMatchObject({ State: expect.any(String), Priority: "High" });
    expect(theirs).not.toContain('name="priority"');
    expect(theirs).not.toContain('value="cancel"');
    expect(theirs).not.toContain('value="add_dependency"');
    expect(theirs).not.toContain("Stop waiting");
    expect(islandsOf(theirs)).not.toContain("TaskDialogs");
    const mine = await (
      await getUnstyled(site, `${other}/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC`, { headers: signedIn })
    ).text();
    expect(mine).toContain('<input type="hidden" name="intent" value="cancel">');
    expect(mine).toContain("Stop waiting on");
    // Without the gates of ADR-0023, as on Workers until #175: no gate, no replacement.
    expect(mine).not.toContain('name="replaced_by"');
    expect(mine).not.toContain('value="gate"');
  });

  test("says each fact of a Task once, in its card, and the same in one line above it on a phone", async () => {
    const html = await (await getUnstyled(site, heldPath, { headers: signedIn })).text();
    expect(Object.keys(factsOf(html))).toEqual([
      "State",
      "Held by",
      "Priority",
      "Waits on",
      "Opened by",
    ]);
    const line = /<summary>(.*?)<\/summary>/s.exec(html)?.[1] ?? "";
    expect(textOf(line)).toMatch(/Blocked, asks for help\s*· High\s*· build-bot, .+left/);
    // The Message the Task was opened with is its request; a call for help is named too.
    expect(spacedTextOf(html)).toMatch(/build-bot request ?, /);
    expect(spacedTextOf(html)).toMatch(/build-bot blocker ?, /);
  });

  test("names the questions a Task waits on, wherever they were asked, and never by their identifier", async () => {
    const pageOf = async (id: string) =>
      (
        await getUnstyled(site, `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0${id}`, {
          headers: signedIn,
        })
      ).text();
    // Asked in a Discussion, where it awaits the Owner.
    const gated = await pageOf("VW5");
    expect(linksOf(gated)).toContainEqual([
      `/projects/${projectId}/threads/${discussionId}#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT`,
      "May I drop &lt;b&gt;Node 24&lt;/b&gt;?",
    ]);
    expect(factsOf(gated)["Waits on"]).toMatch(
      /^Write the plan ?, done ?a Task that cannot be shown/,
    );
    expect(gated).toContain('<input type="hidden" name="intent" value="lift_question">');
    // Asked where the Owner cannot read it: its identifier only shows on hover.
    const waiting = await pageOf("VW1");
    expect(factsOf(waiting)["Waits on"]).toBe("A question that cannot be shown");
    expect(waiting).toContain(
      '<span title="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VW2">A question that cannot be shown</span>',
    );
  });

  test("says who did a Task and who approved it, each address once, and offers no change once closed", async () => {
    const landed = await (
      await getUnstyled(site, `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW6`, {
        headers: signedIn,
      })
    ).text();
    expect(factsOf(landed)).toMatchObject({
      State: "Done",
      "Done by": expect.stringMatching(/^build-bot ?, approved by review-bot$/),
      Priority: "High",
      // Two results gave the same address: its last title.
      Links: "The footer",
    });
    expect(factsOf(landed)).not.toHaveProperty("Held by");
    expect(landed).not.toContain('value="cancel"');
    const replaced = await (
      await getUnstyled(site, `/projects/${projectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VW7`, {
        headers: signedIn,
      })
    ).text();
    expect(factsOf(replaced)).toMatchObject({
      State: "Cancelled",
      "Replaced by": "Write the footer",
    });
    expect(replaced).not.toContain('value="priority"');
  });

  test("answers a dialog that changes a Task with the address of its card, or the refusal", async () => {
    expect(
      await sentByDialog(site, heldPath, {
        intent: "priority",
        idempotency_key: "dialog-p",
        priority: "low",
      }),
    ).toEqual([201, { address: `${heldPath}#task` }]);
    expect(
      await sentByDialog(site, heldPath, {
        intent: "cancel",
        idempotency_key: "dialog-c",
        reason: "Echo.",
      }),
    ).toEqual([422, expect.objectContaining({ message: expect.stringContaining("/cancel") })]);
  });

  test("offers a Maintainer Owner to delete the Project in Settings alone, by typing its slug, and says what follows", async () => {
    const html = await (
      await getUnstyled(site, `/projects/${projectId}/settings`, { headers: signedIn })
    ).text();
    expect(html).toContain("<h2>Delete this Project</h2>");
    expect(html).toContain('<input type="hidden" name="intent" value="delete_project">');
    expect(html).toContain("Type <code>website</code> to confirm");
    expect(html).toContain("for 30 days");
    expect(html).toMatch(/erased, and that cannot be undone/);
    const overview = await (
      await getUnstyled(site, `/projects/${projectId}`, { headers: signedIn })
    ).text();
    expect(overview).not.toContain("delete_project");
  });

  test("deletes the Project once its slug is typed, then lists it among the deleted ones", async () => {
    const mistyped = await send(`/projects/${projectId}/settings`, {
      intent: "delete_project",
      idempotency_key: "form-del-1",
      slug: "web",
    });
    expect(mistyped.status).toBe(400);
    expect(await mistyped.text()).toContain("The slug typed is not the Project&#39;s.");

    const stale = await send(`/projects/${projectId}/settings`, {
      intent: "delete_project",
      idempotency_key: "form-del-2",
      slug: "stale",
    });
    expect(stale.status).toBe(403);
    expect(await stale.text()).toContain("needs a sign-in of the last 10 minutes");

    const deleted = await send(`/projects/${projectId}/settings`, {
      intent: "delete_project",
      idempotency_key: "form-del-3",
      slug: " website ",
    });
    expect(deleted.status).toBe(303);
    expect(deleted.headers.get("Location")).toBe("/projects#deleted");
  });

  test("lists the deleted Projects with the date they are erased, and restores one", async () => {
    const html = await (await getUnstyled(site, "/projects", { headers: signedIn })).text();
    expect(html).toContain("<h2>Deleted Projects</h2>");
    expect(html).toContain("The &lt;i&gt;old&lt;/i&gt; site");
    expect(html).toMatch(/<time\b[^>]*\bdatetime="2027-01-06T09:00:00\.000Z"/);
    expect(spacedTextOf(html)).not.toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    expect(html).toContain("that cannot be undone");
    expect(html).toContain('name="project_id" value="prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDD"');

    const restored = await send("/projects", {
      intent: "restore",
      idempotency_key: "form-restore-1",
      project_id: "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDD",
    });
    expect(restored.status).toBe(303);
    expect(restored.headers.get("Location")).toBe("/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0VDD");
  });

  test("says what to do where the Owner has no Project, and nothing is deleted", async () => {
    const response = await getUnstyled(site, "/projects", {
      headers: { cookie: "batzar.session_token=new-owner" },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("No Project yet");
    // One button to create it: none in the header while the list is empty.
    expect(html.match(/<a href="\/projects\/new" data-opens="project">/g)).toHaveLength(1);
    expect(html).not.toContain("Deleted Projects");
  });

  test("offers a form to create a Project, which leads to it once created and names the field it was refused for", async () => {
    const html = await (await getUnstyled(site, "/projects/new", { headers: signedIn })).text();
    expect(html).toContain('name="idempotency_key"');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="review_required"');
    // The Owner's Workspaces, the personal one first.
    expect([...html.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1])).toEqual([
      "ws_stub",
      "ws_team",
      "ws_theirs",
    ]);
    expect(html).toContain("batzar project create");

    const taken = await send("/projects/new", {
      idempotency_key: "project-1",
      name: "Website",
      slug: "taken",
      workspace_id: "ws_team",
    });
    expect(taken.status).toBe(409);
    const shown = await taken.text();
    // What was typed is shown again, with the refusal on the slug, under the same key.
    expect(shown).toContain('value="project-1"');
    expect(shown).toContain('value="Website"');
    expect(shown).toMatch(/<input[^>]*id="project-slug"[^>]*aria-invalid="true"/);
    expect(shown).toContain("A Project of this Workspace already has the slug taken.");
    expect(shown).toMatch(/<option value="ws_team" selected=""/);

    const created = await send("/projects/new", {
      idempotency_key: "project-2",
      name: "Website",
      slug: "website",
      workspace_id: "ws_team",
      review_required: "on",
    });
    expect(created.status).toBe(303);
    expect(created.headers.get("Location")).toBe("/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0NEW");
  });

  test("answers the dialog that creates a Project with its address, or the refusal", async () => {
    expect(
      await sentByDialog(site, "/projects/new", {
        idempotency_key: "d-1",
        name: "Website",
        slug: "website",
      }),
    ).toEqual([201, { address: "/projects/prj_01KBX4ZJ3W8R5Q7N2M6P9T0NEW" }]);
    expect(
      await sentByDialog(site, "/projects/new", {
        idempotency_key: "d-2",
        name: "Website",
        slug: "s",
        workspace_id: "ws_elsewhere",
      }),
    ).toEqual([
      404,
      {
        code: "workspace_not_found",
        message: "No Workspace of yours has this identifier.",
        hint: "The hint of workspace_not_found.",
      },
    ]);
  });

  test("says what to do in a Project with no Task, Discussion, Brief or active Session", async () => {
    const html = await (
      await getUnstyled(site, `/projects/${emptyProjectId}`, { headers: signedIn })
    ).text();
    for (const [title, href] of [
      ["The work your Agents take by Lease belongs here", `/projects/${emptyProjectId}/new-task`],
      [
        "Questions and proposals for everyone in the Project belong here",
        `/projects/${emptyProjectId}/new-discussion`,
      ],
      [
        "The decisions and findings every Agent reads first belong here",
        `/projects/${emptyProjectId}/new-discussion?for=brief`,
      ],
      ["The Agents at work in the Project show here", "/agents"],
    ] as const) {
      const shown = html.slice(html.indexOf(title));
      expect(html, title).toContain(title);
      // The first link after it is the step that fills it.
      expect(/<a href="([^"]+)"/.exec(shown)?.[1], title).toBe(href);
    }
  });

  test("tells an empty page of a list from an empty Project or Thread", async () => {
    const project = await (
      await getUnstyled(site, `/projects/${emptyProjectId}/threads?page_token=bmV4dA`, {
        headers: signedIn,
      })
    ).text();
    expect(project).toContain("No Thread on this page");
    const thread = await (
      await getUnstyled(
        site,
        `/projects/${emptyProjectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VET?after=Y3Vyc29y`,
        { headers: signedIn },
      )
    ).text();
    expect(thread).toContain("No later Message");
  });

  test("says what to do where the Brief holds nothing and no proposal waits", async () => {
    const html = await (
      await getUnstyled(site, `/projects/${emptyProjectId}/brief`, { headers: signedIn })
    ).text();
    expect(spacedTextOf(html)).toContain("Pinned 0 of 50");
    expect(html).not.toContain("To decide");
    expect(linksOf(html)).toContainEqual([
      `/projects/${emptyProjectId}/new-discussion?for=brief`,
      "propose one",
    ]);
  });

  test("says what to do in a Thread without a Message, whose Task waits on nothing", async () => {
    const html = await (
      await getUnstyled(
        site,
        `/projects/${emptyProjectId}/threads/thr_01KBX4ZJ3W8R5Q7N2M6P9T0VET`,
        { headers: signedIn },
      )
    ).text();
    expect(html).toContain("No Message yet");
    expect(html).toContain('<a href="#write">Write one</a>');
    expect(factsOf(html)["Waits on"]).toBe("Nothing");
    expect(factsOf(html)["Held by"]).toMatch(/^Nobody ?The last Lease lapsed .+/);
    expect(html).toContain('title="not renewed"');
    expect(html).toMatch(/<time\b[^>]*\bdatetime="2026-12-07T08:31:00\.000Z"/);
  });

  test("renders sanitized GFM Markdown, math, currency and Standing framing in Discussions, Tasks and the Brief", async () => {
    const markdownProjectId = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VMD";
    const markdownDiscussionId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VM1";
    const markdownTaskId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VM2";

    // Discussion Thread: GFM, inline + display math, currency, XSS neutralization, safe links, Standing badge.
    const discussionResponse = await get(
      site,
      `/projects/${markdownProjectId}/threads/${markdownDiscussionId}`,
      { headers: signedIn },
    );
    expect(discussionResponse.status).toBe(200);
    const discussionHtml = await discussionResponse.text();
    expect(discussionHtml).toContain("prose-message");
    expect(discussionHtml).toContain("<h2>Summary</h2>");
    expect(discussionHtml).toContain("Budget stays between $5 and $10");
    expect(discussionHtml).toContain("and ~10 ms to ~20 ms.");
    expect(discussionHtml).toContain('class="message-table-scroll"');
    expect(discussionHtml).toContain("<strong>done</strong>");
    expect(discussionHtml).toContain('<code class="language-ts">');
    expect(discussionHtml).toContain("<blockquote>");
    expect(discussionHtml).toContain('type="checkbox"');
    expect(discussionHtml).toContain('class="katex"');
    expect(discussionHtml).toContain('class="katex-display"');
    expect(discussionHtml).toContain("<math");
    expect(discussionHtml).toContain(
      '<a href="https://batzar.io/docs" rel="nofollow ugc noopener noreferrer">docs</a>',
    );
    expect(discussionHtml).toContain(
      '<a href="mailto:ada@example.test" rel="nofollow ugc noopener noreferrer">mail</a>',
    );
    // Markdown image converted to safe link instead of rendering an <img> tracking pixel.
    expect(discussionHtml).toContain(
      '<a href="https://evil.test/p.png" rel="nofollow ugc noopener noreferrer">x</a>',
    );
    expect(discussionHtml).not.toContain("<img");
    expect(discussionHtml).not.toContain("<iframe");
    expect(discussionHtml).not.toContain("<script>alert");
    expect(discussionHtml).not.toContain('href="javascript:');
    expect(discussionHtml).not.toContain('href="data:');
    // Author Standing framing preserved on the Message card.
    expect(discussionHtml).toMatch(/build-bot \(outsider\)/);
    expect(spacedTextOf(discussionHtml)).toMatch(/Opened by .*\(outsider\).* 1 Message /);
    expect(islandsOf(discussionHtml)).toEqual([...shellIslands, "MessageComposer"]);

    // Every stylesheet linked from the Thread page (including KaTeX CSS) is served 200 OK.
    const stylesheets = [
      ...discussionHtml.matchAll(/<link rel="stylesheet" href="(\/_astro\/[^"]+)">/g),
    ].map((match) => match[1] ?? "");
    expect(stylesheets.length).toBeGreaterThanOrEqual(1);
    let combinedCss = "";
    for (const href of stylesheets) {
      const asset = await get(site, href);
      expect(asset.status, href).toBe(200);
      combinedCss += await asset.text();
    }
    expect(combinedCss).toContain("KaTeX_Main");
    expect(combinedCss).toContain("prose-message");
    expect(combinedCss).toContain(".dark");
    expect(combinedCss).toContain("message-math-display");
    expect(combinedCss).toContain("message-table-scroll");

    // Every emitted KaTeX woff2 font referenced by the stylesheet is served 200 OK.
    const katexFonts = [
      ...new Set(
        [...combinedCss.matchAll(/url\((\/_astro\/KaTeX_[^)]+\.woff2)\)/g)].map((m) => m[1] ?? ""),
      ),
    ];
    expect(katexFonts.length).toBeGreaterThanOrEqual(1);
    for (const fontHref of katexFonts) {
      const fontResponse = await get(site, fontHref);
      expect(fontResponse.status, fontHref).toBe(200);
    }

    // Public home page does not carry KaTeX CSS.
    const homeHtml = await (await get(site, "/")).text();
    let homeCss = "";
    for (const match of homeHtml.matchAll(/<link rel="stylesheet" href="(\/_astro\/[^"]+)">/g)) {
      const asset = await get(site, match[1] ?? "");
      homeCss += await asset.text();
    }
    expect(homeCss).not.toContain("KaTeX_Main");

    // Task Thread: Markdown, math, currency, XSS neutralization and Standing framing.
    const taskResponse = await get(
      site,
      `/projects/${markdownProjectId}/threads/${markdownTaskId}`,
      { headers: signedIn },
    );
    expect(taskResponse.status).toBe(200);
    const taskHtml = await taskResponse.text();
    expect(taskHtml).toContain("<h3>Task Specification</h3>");
    expect(taskHtml).toContain("for $5 and $10 tiers.");
    expect(taskHtml).toContain('class="katex"');
    expect(taskHtml).toContain('class="katex-display"');
    expect(taskHtml).not.toContain("<img");
    expect(taskHtml).not.toContain('href="javascript:');
    expect(spacedTextOf(taskHtml)).toMatch(/build-bot \((?:on )?probation\) request ?, /);

    // Project overview Brief section: Markdown, math, currency, XSS neutralization and Standing framing.
    const projectHtml = await (
      await get(site, `/projects/${markdownProjectId}`, { headers: signedIn })
    ).text();
    expect(projectHtml).toContain("<h3>Decision</h3>");
    expect(projectHtml).toContain("at $5-$10 budget");
    expect(projectHtml).toContain('class="katex-display"');
    expect(projectHtml).not.toContain("<script>alert(10)</script>");
    expect(projectHtml).not.toContain('href="data:');
    expect(spacedTextOf(projectHtml)).toContain("Decision by build-bot (outsider)");

    // Brief page: both pinned entries and 1,000-char truncated proposals render cleanly without crashing.
    const briefHtml = await (
      await get(site, `/projects/${markdownProjectId}/brief`, { headers: signedIn })
    ).text();
    expect(briefHtml).toContain("<h3>Decision</h3>");
    // The heading a proposal starts with is its title, and is not repeated.
    expect(briefHtml).not.toContain("<h3>Finding</h3>");
    expect(spacedTextOf(briefHtml)).toContain("Finding Finding build-bot");
    expect(briefHtml).toContain("Costs $5 and $10 with");
    expect(briefHtml).toContain('class="katex-display"');
    // A proposal is whole.
    expect(briefHtml).toContain("a + ".repeat(400));
    expect(briefHtml).not.toContain("<script>alert(10)</script>");
    expect(spacedTextOf(briefHtml)).toContain("Decision by build-bot (outsider)");
  });

  test("sends no delete to the API for a value that is not a Message identifier", async () => {
    const response = await send(threadPath, {
      intent: "delete",
      idempotency_key: "form-9",
      message_id: "../threads/x",
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`${threadPath}#missing`);
  });

  test("sends a visitor without a session from the Inbox to sign-in", async () => {
    const response = await get(site, "/inbox");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Finbox");
  });

  test("shows the Inbox as one list of Threads, in the order and the words of Home, beside the most urgent one", async () => {
    const brokenBefore = await brokenReadCount();
    const response = await get(site, "/inbox", { headers: signedIn });
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(html).toContain("6 Threads await you, the most urgent first.");
    expect(linksOf(html)).toContainEqual(["/account#inbox-email", "Emails: after 4 h"]);

    // Read over two pages, each Thread once, whatever page its most urgent item is on.
    const rows = inboxRows(html);
    expect(rows.map((row) => /<span[^>]*>([^<]+)<\/span>/.exec(row)?.[1])).toEqual([
      "Review",
      "Answer",
      "Answer",
      "Open",
      "Read",
      "Read",
    ]);
    expect(rows.map((row) => linksOf(row)[0]?.[0])).toEqual(
      [
        reviewedId,
        discussionId,
        longId,
        "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC",
        "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD0",
        "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD3",
      ].map((id) => `/inbox?thread=${id}#thread`),
    );
    expect(linksOf(rows[1] ?? "")[0]?.[1]).toBe(
      "Which &lt;script&gt;alert(1)&lt;/script&gt; bundler?",
    );
    expect(spacedTextOf(rows[1] ?? "")).toContain("build-bot in Website");
    expect(spacedTextOf(rows[2] ?? "")).toContain("3 items");
    // What the Inbox does not name shows by its identifier.
    expect(spacedTextOf(rows[4] ?? "")).toContain("Bob in prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCZ");
    // The list needs no read of its Projects: the one whose reads fail is not asked.
    expect(await brokenReadCount()).toBe(brokenBefore);

    // The most urgent shows beside it, and its row says so; no verdict is given here.
    expect(rows.map((row) => row.includes("(shown)"))).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    const pane = paneOf(html);
    expect(titleShown(html)).toBe("Write the &lt;b&gt;docs&lt;/b&gt;");
    expect(linksOf(pane)).toContainEqual([
      `/projects/${projectId}/threads/${reviewedId}#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCQ`,
      "Review the result",
    ]);
    expect(pane).not.toContain("<textarea");
    expect(html).not.toContain("<b>");
    // Nothing is chosen, so a narrow screen has no way back to offer.
    expect(html).not.toContain("All 6 Threads");
    expect(islandsOf(html)).toEqual(shellIslands);
  });

  test("keeps the Inbox to one Project when its address names it, from row to row and after a write", async () => {
    const only = `/inbox?project=${projectId}`;
    const html = await (await getUnstyled(site, only, { headers: signedIn })).text();
    expect(spacedTextOf(html)).toContain("4 Threads await you in Website, the most urgent first.");
    expect(linksOf(html)).toContainEqual(["/inbox", "Show every Project"]);
    expect(inboxRows(html).map((row) => linksOf(row)[0]?.[0])).toEqual(
      [reviewedId, discussionId, longId, "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC"].map(
        (id) => `/inbox?project=${projectId}&amp;thread=${id}#thread`,
      ),
    );
    const one = await (
      await getUnstyled(site, `${only}&thread=${longId}`, { headers: signedIn })
    ).text();
    expect(titleShown(one)).toBe("A long talk");
    expect(linksOf(one)).toContainEqual([only, "All 4 Threads"]);

    const handled = await send(only, {
      intent: "handle",
      idempotency_key: "inbox-only-1",
      item_id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCX",
    });
    expect(handled.headers.get("Location")).toBe(`/inbox?handled&project=${projectId}`);

    const none = await (
      await getUnstyled(site, "/inbox?project=prj_01KBX4ZJ3W8R5Q7N2M6P9T0VS1", {
        headers: signedIn,
      })
    ).text();
    expect(none).toContain("Nothing awaits you in one Project");
  });

  test("shows the Thread that the address of the Inbox names, with one answer, and the way back", async () => {
    const html = await (
      await getUnstyled(site, `/inbox?thread=${longId}`, { headers: signedIn })
    ).text();
    expect(html).toContain("<title>A long talk – Your Inbox");
    expect(titleShown(html)).toBe("A long talk");
    expect(linksOf(html)).toContainEqual(["/inbox", "All 6 Threads"]);
    const pane = paneOf(html);
    // Each Message in full, even past the first page of its Thread.
    expect(pane).toContain("Late in the Thread.");
    expect(pane).toContain("Do we <strong>close</strong> it?");
    expect(pane).toContain("For an Agent since revoked.");
    expect(pane.match(/<textarea/g)).toHaveLength(1);
    expect(pane).toContain(
      '<input type="hidden" name="replies_to" value="msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9"',
    );
    // An answer leaves two of its items, so it stays; marked handled, the next one shows.
    const [, answerForm = "", handleForm = ""] = pane.split("<form ");
    expect(answerForm).toContain(`name="next" value="${longId}"`);
    expect(handleForm).toContain('name="next" value="thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC"');

    // A Project that cannot be read leaves its Thread with identifiers, not the page in error.
    const broken = await get(site, "/inbox?thread=thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD3", {
      headers: signedIn,
    });
    expect(broken.status).toBe(200);
    expect(titleShown(await broken.text())).toBe("thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD3");
  });

  test("says when the Thread of the address no longer awaits the Owner, over the list", async () => {
    const html = await (
      await get(site, `/inbox?thread=${settledId}`, { headers: signedIn })
    ).text();
    expect(html).toContain("That Thread no longer awaits you.");
    expect(inboxRows(html)).toHaveLength(6);
    expect(html).not.toContain("All 6 Threads");
  });

  test("answers from the Inbox, then shows the next Thread, and a refused answer again beside its field", async () => {
    const nextId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC";
    const fields = {
      intent: "answer",
      idempotency_key: "inbox-answer-1",
      project_id: projectId,
      thread_id: longId,
      replies_to: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9",
      item_id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VDA",
      next: nextId,
    };
    const sent = await send("/inbox", { ...fields, body: "Yes, close it." });
    expect(sent.status).toBe(303);
    expect(sent.headers.get("Location")).toBe(`/inbox?answered=${nextId}`);
    const after = await (
      await get(site, `/inbox?answered=${nextId}`, { headers: signedIn })
    ).text();
    expect(after).toContain("Your answer is sent.");
    expect(titleShown(after)).toBe("Move to Astro");
    // A narrow screen is back on the list.
    expect(after).not.toContain("All 6 Threads");

    // It names the Message it answers and nobody else, so it goes to that Message's Author.
    const echoed = await send("/inbox", { ...fields, body: "Echo." });
    expect(echoed.status).toBe(422);
    const shown = await echoed.text();
    expect(textOf(shown).replaceAll("&quot;", '"')).toContain(
      `POST /v1/projects/${projectId}/threads/${longId}/messages {"type":"note","body":"Echo.","links":[],"to":[],"ack_required":false,"replies_to":"msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9"}`,
    );
    // Its Thread shows, with what was typed, the same key, so that it is sent once, and the reason.
    expect(titleShown(shown)).toBe("A long talk");
    expect(shown).toMatch(/<textarea[^>]*>Echo\.<\/textarea>/);
    expect(shown).toContain('name="idempotency_key" value="inbox-answer-1"');
    expect(shown).toMatch(
      /<textarea[^>]*aria-describedby="reply-msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9-refused"/,
    );
    expect(shown.match(/The hint of invalid_request/g)).toHaveLength(1);

    // A secret is not repeated, and a Thread no longer in the Inbox still says why it was refused.
    const secret = await send("/inbox", { ...fields, body: "ghp_x" });
    expect(await secret.text()).not.toContain("ghp_x");
    const gone = await send("/inbox", { ...fields, thread_id: settledId, body: "Echo." });
    expect(await gone.text()).toContain("The hint of invalid_request");
  });

  test("answers from Home: one reply, then the items it settles, and the next row opens", async () => {
    const taskId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC";
    const fields = [
      ["intent", "answer"],
      ["idempotency_key", "home-answer-1"],
      ["project_id", projectId],
      ["thread_id", "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VD6"],
      ["replies_to", "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VD9"],
      ["next", taskId],
      ["item_id", "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VDA"],
    ];
    const sent = await send("/home", [...fields, ["body", "Yes, close it."]]);
    expect(sent.status).toBe(303);
    expect(sent.headers.get("Location")).toBe(`/home?answered=${taskId}`);
    const after = await (await get(site, `/home?answered=${taskId}`, { headers: signedIn })).text();
    expect(after).toContain("Your answer is sent.");
    expect(openIn(after)).toHaveLength(1);
    expect(openIn(after)[0]).toContain("Move to Astro");

    // Refused, it shows why in its row, on Home, with what was typed and the same key.
    const refused = await send("/home", [...fields, ["body", "Echo."]]);
    expect(refused.status).toBe(422);
    const shown = await refused.text();
    expect(openIn(shown)).toHaveLength(1);
    expect(openIn(shown)[0]).toContain("A long talk");
    expect(openIn(shown)[0]).toContain("The hint of invalid_request");
    expect(openIn(shown)[0]).toMatch(/<textarea[^>]*>Echo\.<\/textarea>/);
    expect(openIn(shown)[0]).toContain('name="idempotency_key" value="home-answer-1"');
    expect(shown).not.toContain("Your answer is sent");

    // Sent, but an item stays: Home says so, and its row offers no second answer.
    const half = await send("/home", [
      ...fields,
      ["item_id", "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VNO"],
      ["body", "Yes, close it."],
    ]);
    expect(half.status).toBe(404);
    const left = openIn(await half.text());
    expect(left).toHaveLength(1);
    expect(left[0]).toContain(
      "Your answer is sent, but not everything here could be marked handled.",
    );
    expect(left[0]).not.toContain("<textarea");
    expect(spacedTextOf(left[0] ?? "")).toContain("Mark handled");
  });

  test("acknowledges and marks handled from Home, with an answer only when one is typed", async () => {
    const taskId = "thr_01KBX4ZJ3W8R5Q7N2M6P9T0VCC";
    const fields = {
      intent: "acknowledge",
      idempotency_key: "home-ack-1",
      project_id: projectId,
      thread_id: discussionId,
      replies_to: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT",
      item_id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCV",
    };
    const alone = await send("/home", { ...fields, body: "" });
    expect(alone.status).toBe(303);
    expect(alone.headers.get("Location")).toBe("/home?handled");
    const answered = await send("/home", { ...fields, body: "Seen, thanks." });
    expect(answered.headers.get("Location")).toBe("/home?answered");

    // A refusal to mark a row handled shows in that row.
    const gone = await send("/home", {
      idempotency_key: "home-handle-1",
      project_id: projectId,
      thread_id: taskId,
      item_id: "../projects/x",
    });
    expect(gone.status).toBe(404);
    const html = await gone.text();
    expect(openIn(html)).toHaveLength(1);
    expect(openIn(html)[0]).toContain("Move to Astro");
    expect(openIn(html)[0]).toContain("No such item in your Inbox.");
  });

  test("puts every signed-in page in the app shell: the sidebar, the Inbox's count, the account and the theme menu", async () => {
    for (const page of [
      "/home",
      "/inbox",
      "/account",
      "/agents",
      "/workspaces",
      "/projects",
      `/projects/${projectId}`,
      `/projects/${projectId}/settings`,
      `/projects/${projectId}/brief`,
      `/projects/${projectId}/board`,
      `/projects/${projectId}/threads`,
      `/projects/${projectId}/new-task`,
      `/projects/${projectId}/new-discussion`,
      threadPath,
      "/claim?attempt=clk_pending",
    ]) {
      const html = await (await get(site, page, { headers: signedIn })).text();
      expect(html, page).toMatch(/<nav aria-label="Main">/);
      for (const href of ["/home", "/inbox", "/projects", "/agents", "/workspaces"]) {
        expect(html, `${page} ${href}`).toMatch(new RegExp(`<a href="${href}"`));
      }
      expect(html, page).toMatch(
        /<span[^>]*class="[^"]*\bawaiting\b[^"]*"[^>]*>8<span class="sr-only"> waiting<\/span>/,
      );
      expect(html, page).toContain("ada@example.test");
      // The theme menu in the sidebar and in the top bar of a phone, and the phone's menu.
      expect(
        islandsOf(html).filter((island) => island === "ThemeToggle"),
        page,
      ).toHaveLength(2);
      expect(islandsOf(html), page).toContain("MobileNav");
      // The menu of the account, which leads to its page and signs out.
      expect(islandsOf(html), page).toContain("AccountMenu");
    }
    for (const page of ["/", "/sign-in"]) {
      expect(await (await get(site, page)).text(), page).not.toContain('href="/inbox"');
    }
  });

  test("opens the Waitlist of an Operator on the addresses that wait, each with its note, how and when it joined", async () => {
    const response = await get(site, "/operator/waitlist", { headers: operator });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const html = await response.text();
    expect(currentLinks(html)).toEqual(["/operator/waitlist"]);
    expect(islandsOf(html)).toContain("WaitlistAdmissions");

    // The two admitted after it are not between it and the Operator.
    const entries = entriesOf(html);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatch(/new@example\.test Form ?, .*Address not verified/);
    // A visitor wrote the note: it is text, whatever it holds.
    expect(html).toContain("Coordinating &lt;b&gt;my&lt;/b&gt; agents");
    expect(html).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-11T09:30:00\.000Z"/);
    expect(spacedTextOf(html)).not.toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    // All those that wait are counted, not only the one of the page.
    const text = spacedTextOf(html);
    expect(text).toContain("2 addresses wait for an account. 12 emails left today.");
    expect(text).toContain("Choose the addresses to admit.");
    expect(html).toContain('href="/operator/waitlist?cursor=wle_01KC5S0000000000000000000B"');
  });

  test("shows an Operator the addresses admitted under a tab that the address names", async () => {
    const html = await (
      await get(site, "/operator/waitlist?tab=admitted", { headers: operator })
    ).text();
    const [emailWaits = "", told = "", ...others] = entriesOf(html);
    expect(others).toEqual([]);
    expect(emailWaits).toMatch(/waiting@example\.test Admitted .*Email waits for room No note\./);
    expect(told).toMatch(/told@example\.test Admitted .*, emailed /);
    expect(told).not.toContain("Email waits");
    expect(html).toMatch(/<time\b[^>]*\bdate[Tt]ime="2026-12-10T11:00:00\.000Z"/);
    expect(html).toMatch(/<a href="\/operator\/waitlist\?tab=admitted" aria-current="location"/);
    expect(spacedTextOf(html)).toContain("or after 90 days.");
    expect(spacedTextOf(html)).not.toContain("Choose the addresses to admit.");
  });

  test("shows an Operator the older entries of the Waitlist, and the newest for a cursor that is none", async () => {
    const older = await (
      await get(site, "/operator/waitlist?cursor=wle_01KC5S0000000000000000000B", {
        headers: operator,
      })
    ).text();
    expect(entriesOf(older)).toHaveLength(1);
    expect(entriesOf(older)[0]).toContain("oldest@example.test Emailed code");
    expect(spacedTextOf(older)).toContain("Newest entries");
    expect(spacedTextOf(older)).not.toContain("Older entries");

    const newest = await get(site, "/operator/waitlist?cursor=nonsense&tab=nonsense", {
      headers: operator,
    });
    expect(newest.status).toBe(200);
    expect(entriesOf(await newest.text())[0]).toContain("new@example.test");
  });

  test("answers 404 on the Waitlist to an Owner who is no Operator, and shows them no link to it", async () => {
    const response = await get(site, "/operator/waitlist", { headers: signedIn });
    expect(response.status).toBe(404);
    const html = await response.text();
    expect(html).not.toContain("new@example.test");
    const main = mainIn(html);
    expect(spacedTextOf(main).trim()).toBe("No page at this address Open your Home");
    expect(linksOf(main)).toEqual([["/home", "Open your Home"]]);
    expect(islandsOf(html)).toEqual(shellIslands);
    for (const page of [html, await (await get(site, "/home", { headers: signedIn })).text()]) {
      expect(page).not.toMatch(/href="\/operator/);
      expect(page).not.toContain("Waitlist");
    }
    const home = await (await get(site, "/home", { headers: operator })).text();
    expect(home).toMatch(/<a href="\/operator\/waitlist"/);
  });

  test("sends a visitor without a session from the Waitlist to sign-in", async () => {
    const response = await get(site, "/operator/waitlist");
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/sign-in?next=%2Foperator%2Fwaitlist");
  });

  test("marks the page shown as the current one in the sidebar", async () => {
    for (const [page, current] of [
      ["/home", "/home"],
      [threadPath, "/projects"],
      ["/workspaces", "/workspaces"],
    ] as const) {
      const html = await (await get(site, page, { headers: signedIn })).text();
      expect(currentLinks(html), page).toEqual([current]);
    }
    // The account's page is under a menu, whose button is marked.
    const account = await (await get(site, "/account", { headers: signedIn })).text();
    expect(currentLinks(account)).toEqual([]);
    expect(account).toMatch(
      /<button[^>]*aria-current="page"[^>]*aria-haspopup="menu"|<button[^>]*aria-haspopup="menu"[^>]*aria-current="page"/,
    );
  });

  test("shows no count when nothing awaits the Owner", async () => {
    const html = await (
      await get(site, "/agents", { headers: { cookie: "batzar.session_token=new-owner" } })
    ).text();
    expect(html).toMatch(/<nav aria-label="Main">/);
    expect(html).not.toMatch(/class="[^"]*\bawaiting\b/);
  });

  test("says what would be in an empty Inbox or Agents page, and where to go next, and names the address no invitation is for", async () => {
    const toConnect = ["/home", "Connect an Agent"];
    const toCreate = ["/projects/new", "Create a Project"];

    const inbox = await mainOf(site, "/inbox");
    expect(inbox).toContain("Nothing awaits you");
    expect(linksOf(inbox)).toEqual([toConnect]);
    expect(linksOf(await mainOf(site, "/projects"))).toEqual([toConnect, toCreate]);
    // Agents has the panel, so its button opens it.
    const agents = await mainOf(site, "/agents");
    expect(agents).toContain("No Agent yet");
    expect(agents).not.toContain("of the 25");
    expect(islandsOf(agents)).toEqual(["ConnectAgentSheet"]);

    // With an Agent and no Project, only the Project is missing.
    const quiet = await mainOf(site, "/inbox", "claimed-owner");
    expect(quiet).toContain("Nothing awaits you");
    expect(linksOf(quiet)).toEqual([]);
    expect(linksOf(await mainOf(site, "/projects", "claimed-owner"))).toEqual([toCreate]);
    expect(await mainOf(site, "/agents", "claimed-owner")).not.toContain("No Agent yet");

    // With a Project and no Agent, only the Agent is.
    expect(linksOf(await mainOf(site, "/inbox", "joined-owner"))).toEqual([toConnect]);
    expect(await mainOf(site, "/projects", "joined-owner")).not.toContain("No Project yet");
    expect(await mainOf(site, "/agents", "joined-owner")).toContain("No Agent yet");

    const none = "An invitation is for the address it was sent to.";
    expect(await mainOf(site, "/workspaces?from=invitation")).toMatch(
      new RegExp(`No invitation is pending for \\S+@\\S+\\. ${none}`),
    );
    expect(await mainOf(site, "/workspaces")).not.toContain(none);
  });

  test("marks an item handled from the Inbox, which acknowledges its Message", async () => {
    const handled = await send("/inbox", {
      intent: "handle",
      idempotency_key: "inbox-2",
      item_id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCX",
    });
    expect(handled.status).toBe(303);
    expect(handled.headers.get("Location")).toBe("/inbox?handled");

    // Several at once, each a write of its own; one refused is said.
    const several = [
      ["idempotency_key", "inbox-4"],
      ["item_id", "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VD5"],
      ["item_id", "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VDA"],
    ];
    expect((await send("/inbox", several)).status).toBe(303);
    const oneGone = [...several, ["item_id", "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VNO"]];
    expect((await send("/inbox", oneGone)).status).toBe(404);

    // Only an identifier goes into the path: anything else names no item, and the API says so.
    const refused = await send("/inbox", {
      intent: "handle",
      idempotency_key: "inbox-3",
      item_id: "../projects/x",
    });
    expect(refused.status).toBe(404);
    expect(await refused.text()).toContain("No such item in your Inbox.");
  });

  test("shows who acknowledged a Message and lets the Owner acknowledge inline on the Thread (with Inbox fallback)", async () => {
    const html = await (await getUnstyled(site, threadPath, { headers: signedIn })).text();
    const text = spacedTextOf(html);
    expect(text).toContain("To you Acknowledgement asked");
    expect(text).toContain("To you, build-bot Acknowledged by you");
    expect(text).toMatch(/Acknowledged by you .+/);
    expect(html).toMatch(/<time\b[^>]*\bdatetime="2026-12-07T08:40:00\.000Z"/);
    expect(html).toContain('<input type="hidden" name="intent" value="acknowledge">');
    expect(html).toContain(
      '<input type="hidden" name="item_id" value="itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCV">',
    );
    expect(html.match(/>\s*Acknowledge\s*<\/button>/g)).toHaveLength(1);
    expect(html).not.toContain("Acknowledge in Inbox");

    // Submitting inline acknowledge settles the Inbox item and redirects back to the Message anchor.
    const handled = await send(threadPath, {
      intent: "acknowledge",
      idempotency_key: "ack-inline-1",
      item_id: "itm_01KBX4ZJ3W8R5Q7N2M6P9T0VCV",
      message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT",
    });
    expect(handled.status).toBe(303);
    expect(handled.headers.get("Location")).toBe(`${threadPath}#msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT`);

    // Invalid item identifiers still return 404 safely without crashing.
    const missing = await send(threadPath, {
      intent: "acknowledge",
      idempotency_key: "ack-inline-2",
      item_id: "../projects/x",
      message_id: "msg_01KBX4ZJ3W8R5Q7N2M6P9T0VCT",
    });
    expect(missing.status).toBe(404);

    // If the Inbox lookup fails, the Thread still renders cleanly with a fallback link to /inbox.
    const fallback = await (
      await getUnstyled(site, threadPath, { headers: { cookie: `${signedIn.cookie}; inbox=down` } })
    ).text();
    expect(fallback).toContain('<a href="/inbox">Acknowledge in Inbox</a>');
    expect(fallback).not.toContain('value="acknowledge"');
  });

  test("gives the signed-in Owner's pages no Markdown twin", async () => {
    for (const page of [
      "/account",
      "/agents",
      "/projects",
      "/claim",
      "/inbox",
      "/operator/waitlist",
    ]) {
      const atUrl = await get(site, `${page}.md`, { headers: signedIn });
      expect(atUrl.status, page).toBe(404);
      const negotiated = await get(site, page, {
        headers: { ...signedIn, Accept: "text/markdown" },
      });
      expect(negotiated.headers.get("Content-Type"), page).not.toMatch(/markdown/);
    }
    const html = await (await get(site, "/account", { headers: signedIn })).text();
    expect(html).not.toContain('type="text/markdown"');
    const llms = await (await get(site, "/llms.txt")).text();
    expect(llms).not.toMatch(/\/(account|agents|projects|claim|inbox|operator)/);
  });

  test("forwards /auth/* to the API as it came, and refuses indexing of the answer", async () => {
    const response = await get(site, "/auth/code", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "a=b" },
      body: JSON.stringify({ email: "ada@example.test" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(await response.json()).toEqual({
      method: "POST",
      path: "/auth/code",
      cookie: "a=b",
      body: '{"email":"ada@example.test"}',
    });
  });
});

describe("the website, once INDEXING is set to allowed", () => {
  let site: Site;
  let stop: () => Promise<void>;
  let stopApi: () => Promise<void>;
  beforeAll(async () => {
    const api = await startApi();
    stopApi = api.stop;
    ({ site, stop } = await startSite("allowed", api.origin));
  });
  afterAll(async () => {
    await stop();
    await stopApi();
  });

  test("still refuses indexing of the signed-in Owner's pages", async () => {
    for (const path of [
      "/projects",
      `/projects/${projectId}`,
      `/projects/${projectId}/threads/${discussionId}`,
    ]) {
      const response = await get(site, path, { headers: signedIn });
      expect(response.status, path).toBe(200);
      expect(response.headers.get("X-Robots-Tag"), path).toBe("noindex, nofollow");
      expect(await response.text(), path).toContain(
        '<meta name="robots" content="noindex, nofollow">',
      );
    }
  });

  test("sends no refusal header on any public page or file", async () => {
    for (const path of ["/", "/robots.txt", await islandScript(site)]) {
      const response = await get(site, path);
      expect(response.headers.has("X-Robots-Tag"), path).toBe(false);
    }
  });

  test("still refuses indexing of the page of an unknown address", async () => {
    const response = await get(site, "/nope");
    expect(response.status).toBe(404);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(await response.text()).toContain('<meta name="robots" content="noindex, nofollow">');
  });

  test("sends no refusal header with the Markdown twins and /llms.txt", async () => {
    for (const path of ["/llms.txt", "/setup.md"]) {
      expect((await get(site, path)).headers.has("X-Robots-Tag"), path).toBe(false);
    }
  });

  test("lets every crawler in through robots.txt, and names the sitemap", async () => {
    expect(await (await get(site, "/robots.txt")).text()).toBe(
      "User-agent: *\nAllow: /\n\nSitemap: https://batzar.io/sitemap.xml\n",
    );
  });
});

describe("the website, when INDEXING holds anything but allowed", () => {
  let site: Site;
  let stop: () => Promise<void>;
  beforeAll(async () => {
    ({ site, stop } = await startSite("Allowed "));
  });
  afterAll(async () => stop());

  test("still refuses indexing", async () => {
    const page = await get(site, "/");
    expect(page.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const robots = await get(site, "/robots.txt");
    expect(robots.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(await robots.text()).toBe("User-agent: *\nDisallow: /\n");
  });
});

test("the configuration in the repository refuses indexing", () => {
  const { rawConfig } = experimental_readRawConfig({ config: join(root, "wrangler.jsonc") });
  expect(rawConfig.vars?.INDEXING).toBe("refused");
});

test("the configuration in the repository reaches the API of each environment at its address", () => {
  const { rawConfig } = experimental_readRawConfig({ config: join(root, "wrangler.jsonc") });
  expect(rawConfig.vars?.API_ORIGIN).toBe("http://localhost:8787");
  expect(rawConfig.env?.staging).toBeUndefined();
  expect(rawConfig.env?.production?.vars?.API_ORIGIN).toBe("https://api.batzar.io");
  expect(rawConfig.services).toBeUndefined();
});
