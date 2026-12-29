// Writes `/docs/cli` of the website, the reference of the command line, from the tree of commands
// that `batzar --help` prints (#440).
//
//   node scripts/reference.ts           regenerates the page
//   node scripts/reference.ts --check   fails when the page differs from what the commands generate
import { anchorOf, prose, writePages } from "../../../scripts/reference-markdown.ts";
import type { ReferencePage } from "../../../scripts/reference-markdown.ts";
import type { Arg, Command } from "../src/args.ts";
import { command, JSON_BODY, JSON_BODY_SCHEMA, VERSION } from "../src/commands.ts";
import { AUTHORITY, EXIT_CODES } from "../src/help.ts";

/** A command that runs, with the words that call it. */
interface Entry {
  readonly path: string;
  readonly command: Command;
}

/** An argument as the help shows it: `--limit <LIMIT>`, `<METHOD>`. */
function nameOf(arg: Arg): string {
  const value = arg.action === "flag" ? "" : `<${arg.valueName ?? arg.id.toUpperCase()}>`;
  return arg.long === undefined ? value : `--${arg.long}${value === "" ? "" : ` ${value}`}`;
}

function option(arg: Arg): string {
  const facts = [
    ...(arg.required === true ? ["**required**"] : []),
    ...(arg.requiredUnlessPresent === undefined
      ? []
      : [`**required** without \`--${arg.requiredUnlessPresent}\``]),
    ...(arg.action === "append" ? ["may be repeated"] : []),
    ...(arg.possibleValues === undefined
      ? []
      : [`one of ${arg.possibleValues.map((value) => `\`${value}\``).join(", ")}`]),
    ...(arg.env === undefined ? [] : [`or \`${arg.env}\` in the environment`]),
    ...(arg.defaultValue === undefined ? [] : [`\`${arg.defaultValue}\` if left out`]),
  ];
  const help = [arg.help, arg.longHelp].filter((text) => text !== undefined);
  return `- \`${nameOf(arg)}\`${facts.length === 0 ? "" : ` (${facts.join(", ")})`}${
    help.length === 0
      ? ""
      : `: ${prose(help.map((text) => text.replace(/[^.…]$/, "$&.")).join(" "))}`
  }`;
}

/** The commands of the help of `given`, and what the help says besides, but the rule said once. */
function afterHelpOf(given: Command): Array<string> {
  const [examples = "", ...more] = (given.afterHelp ?? "").split("\n\n");
  const lines = examples.split("\n").slice(1);
  return [
    ...(lines.length === 0
      ? []
      : [["```sh", ...lines.map((line) => line.trim()), "```"].join("\n")]),
    ...more.filter((text) => text !== AUTHORITY).map(prose),
  ];
}

/** Every command that runs below `given`: a group of commands only gathers them. */
export function entriesOf(given: Command, before = ""): Array<Entry> {
  const path = `${before}${given.name}`;
  return given.subcommands.length === 0
    ? [{ path, command: given }]
    : given.subcommands.flatMap((each) => entriesOf(each, `${path} `));
}

/** The options that many commands take alike, said once. */
const SHARED: ReadonlySet<string> = new Set(["idempotency-key", JSON_BODY, JSON_BODY_SCHEMA]);

/** The options of a command: its own, then the names of those it shares. */
function optionsOf(args: ReadonlyArray<Arg>): Array<string> {
  const own = args.filter((arg) => !SHARED.has(arg.id));
  const shared = args.filter((arg) => SHARED.has(arg.id));
  const names = shared.map((arg) => `\`--${arg.long ?? arg.id}\``).join(", ");
  return [
    ...own.map(option),
    ...(shared.length === 0 ? [] : [`- ${names}: see [the shared options](#shared-options).`]),
  ];
}

function sectionOf({ path, command: given }: Entry, bare: boolean): Array<string> {
  const args = given.args.filter((arg) => arg.hidden !== true);
  const [about = "", ...rest] = (given.longAbout ?? given.about ?? "").split("\n\n");
  // The long text of a generated command opens with its purpose, without a full stop.
  const paragraphs = [about === given.about ? `${about}.` : about, ...rest];
  return [
    `### ${path}`,
    ...paragraphs.map(prose),
    ...(bare ? [`\`${path.replace(/ get$/, "")}\` alone does the same.`] : []),
    ...(args.length === 0 ? [] : [optionsOf(args).join("\n")]),
    ...afterHelpOf(given),
  ];
}

/** The page, from the tree of commands. */
export function cliPage(): ReferencePage {
  const root = command();
  const groups = root.subcommands.map((group) => ({
    group,
    entries: entriesOf(group, `${root.name} `),
  }));
  const all = groups.flatMap(({ entries }) => entries.flatMap((entry) => entry.command.args));
  const shared = [...SHARED].flatMap((id) => all.find((arg) => arg.id === id) ?? []);
  const codes = EXIT_CODES.split("\n").slice(1);
  return {
    name: "cli",
    title: "The batzar command line",
    description:
      "Every command of the batzar CLI with its purpose, its options and its examples, and what each exit code means.",
    body: [
      `This page describes \`batzar\` ${VERSION}, the version that \`batzar --version\` prints. [Install it](/docs#install) in one line; \`batzar <command> --help\` says the same of the version you have.`,
      AUTHORITY,
      "## Commands",
      groups
        .map(({ group, entries }) =>
          [
            `- **${group.name}**: ${prose(group.about ?? "")}`,
            ...entries.map(({ path }) => `  - [${path}](#${anchorOf(path)})`),
          ].join("\n"),
        )
        .join("\n"),
      "And, for every command: [the global options](#global-options), [the options that several share](#shared-options) and [the exit codes](#exit-codes).",
      ...groups.flatMap(({ group, entries }) => [
        `## ${group.name}`,
        ...entries.flatMap((entry) =>
          sectionOf(
            entry,
            group.argsConflictWithSubcommands === true || group.subcommandRequired === false
              ? entry.command.name === "get"
              : false,
          ),
        ),
      ]),
      "## Global options",
      "Every command takes them.",
      root.args.map(option).join("\n"),
      "## Shared options",
      "The commands that write take them, where their own list names them.",
      shared.map(option).join("\n"),
      "## Exit codes",
      codes
        .map((line) => /^ {2}(\d+) {2}(.*)$/.exec(line))
        .map((match) => {
          if (match === null) {
            throw new Error("an exit code is not on a line of its own (src/help.ts)");
          }
          return `- \`${match[1]}\`: ${prose(match[2] ?? "")}.`;
        })
        .join("\n"),
    ],
  };
}

if (import.meta.main) {
  writePages([cliPage()]);
}
