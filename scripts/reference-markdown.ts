// What the generators of the reference pages of the website share (#440): `apps/cli/scripts/reference.ts`
// writes `/docs/cli`, `apps/api/scripts/reference.ts` writes `/docs/mcp` and `/docs/api`. Each page
// is Markdown, so its source is also its twin for agents (ADR-0016).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** One page of the reference. */
export interface ReferencePage {
  /** The end of its address, `/docs/<name>`. */
  readonly name: "cli" | "mcp" | "api";
  readonly title: string;
  readonly description: string;
  /** The Markdown under the title. */
  readonly body: ReadonlyArray<string>;
}

/** Where the website keeps the source of a page. */
export function pagePath(name: ReferencePage["name"]): string {
  return fileURLToPath(new URL(`../apps/web/src/pages/docs/${name}.md`, import.meta.url));
}

/** The source of a page. */
export function sourceOf({ title, description, body }: ReferencePage): string {
  const frontmatter = [
    "---",
    "# Generated: `pnpm reference` writes it. Do not edit.",
    "layout: ../../layouts/Guide.astro",
    `title: ${title}`,
    `description: ${description}`,
    "---",
  ].join("\n");
  return `${[frontmatter, `# ${title}`, ...body].join("\n\n")}\n`;
}

/** The end of the anchor that the website gives a heading, as GitHub does. */
export function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s_-]/gu, "")
    .replaceAll(" ", "-");
}

/**
 * A text of the sources as Markdown: they write code between backticks, and their options, such as
 * `--json`, bare. What Markdown would read as a tag or as emphasis is escaped.
 */
export function prose(text: string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part
            .replaceAll(/[<*]/g, String.raw`\$&`)
            .replaceAll(/(?<![\w-])--[a-z][a-z-]*[a-z]/g, "`$&`"),
    )
    .join("");
}

/** What a JSON schema says of a value, in the two dialects that the API and its tools write. */
export interface JsonSchema {
  readonly $ref?: string;
  readonly type?: string;
  readonly description?: string;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: ReadonlyArray<string>;
  readonly items?: JsonSchema;
  readonly enum?: ReadonlyArray<unknown>;
  readonly anyOf?: ReadonlyArray<JsonSchema>;
  readonly format?: string;
  readonly nullable?: boolean;
  readonly default?: unknown;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly maxItems?: number;
}

/** Finds the schema that a `$ref` names. */
export type Resolve = (ref: string) => JsonSchema;

function resolved(schema: JsonSchema, resolve: Resolve): JsonSchema {
  return schema.$ref === undefined ? schema : { ...resolve(schema.$ref), ...schema };
}

/** The values a schema takes, in a few words. */
function kindOf(given: JsonSchema, resolve: Resolve): string {
  const schema = resolved(given, resolve);
  const orNull = schema.nullable === true ? " or null" : "";
  if (schema.anyOf !== undefined) {
    return schema.anyOf.map((each) => kindOf(each, resolve)).join(" or ");
  }
  if (schema.enum !== undefined) {
    const values = schema.enum.map((value) => `\`${String(value)}\``);
    return `${values.length === 1 ? "" : "one of "}${values.join(", ")}${orNull}`;
  }
  if (schema.type === "array") {
    return `list of ${schema.items === undefined ? "values" : kindOf(schema.items, resolve)}${orNull}`;
  }
  if (schema.format === "date-time") {
    return `date${orNull}`;
  }
  return `${schema.type ?? "any value"}${orNull}`;
}

function limitsOf(schema: JsonSchema): Array<string> {
  const { minimum, maximum, maxLength, maxItems } = schema;
  return [
    ...(minimum !== undefined && maximum !== undefined && maximum < Number.MAX_SAFE_INTEGER
      ? [`${minimum} to ${maximum}`]
      : []),
    ...(maxLength === undefined ? [] : [`${maxLength} characters at most`]),
    ...(maxItems === undefined ? [] : [`${maxItems} at most`]),
    ...(schema.default === undefined || (Array.isArray(schema.default) && !schema.default.length)
      ? []
      : [`\`${JSON.stringify(schema.default)}\` if left out`]),
  ];
}

/** One line on a named value, then a line for each value inside it. */
export function field(
  name: string,
  given: JsonSchema,
  options: { required: boolean; resolve: Resolve; depth?: number },
): Array<string> {
  const { required, resolve, depth = 0 } = options;
  const schema = resolved(given, resolve);
  const facts = [
    kindOf(schema, resolve),
    ...(required ? ["**required**"] : []),
    ...limitsOf(schema),
  ].join(", ");
  const said = schema.description === undefined ? "" : `: ${prose(schema.description)}`;
  const inside = schema.type === "array" && schema.items ? schema.items : schema;
  return [
    `${"  ".repeat(depth)}- \`${name}\` (${facts})${said}`,
    ...fields(inside, { resolve, depth: depth + 1 }),
  ];
}

/** A line for each value of an object, and for those inside them. */
export function fields(
  given: JsonSchema,
  options: { resolve: Resolve; depth?: number },
): Array<string> {
  const schema = resolved(given, options.resolve);
  return Object.entries(schema.properties ?? {}).flatMap(([name, each]) =>
    field(name, each, { ...options, required: schema.required?.includes(name) === true }),
  );
}

/** Writes the pages, or with `--check` fails when one differs from what its sources generate. */
export function writePages(pages: ReadonlyArray<ReferencePage>): void {
  for (const page of pages) {
    const path = pagePath(page.name);
    const source = sourceOf(page);
    if (!process.argv.includes("--check")) {
      writeFileSync(path, source);
    } else if (readPage(page.name) !== source) {
      console.error(`${path} differs from what it is generated from: run \`pnpm reference\`.`);
      process.exitCode = 1;
    }
  }
}

/** The page as it is committed, or nothing where it is not. */
export function readPage(name: ReferencePage["name"]): string | undefined {
  try {
    return readFileSync(pagePath(name), "utf8");
  } catch {
    return undefined;
  }
}
