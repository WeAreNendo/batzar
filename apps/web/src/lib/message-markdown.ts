import { fromHtml } from "hast-util-from-html";
import { defaultSchema } from "hast-util-sanitize";
import type { Schema } from "hast-util-sanitize";
import type { Element, ElementContent, Root as HastRoot, RootContent, Text } from "hast";
import katex from "katex";
import type { Root as MdastRoot } from "mdast";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import type { Options as RemarkRehypeOptions } from "remark-rehype";
import { unified } from "unified";
import type { Plugin } from "unified";
import { SKIP, visit } from "unist-util-visit";
import { remarkCurrencySafeMath } from "./math-extension.ts";
import type { InlineMathNode, MathNode } from "./math-extension.ts";

const messageLinkRelTokens = ["nofollow", "ugc", "noopener", "noreferrer"] as const;

/** Link relationship enforced on every link rendered inside an Author's Message body. */
export const messageLinkRel = messageLinkRelTokens.join(" ");

const allowedProtocols = new Set(["http:", "https:", "mailto:"]);
const flowParents = new Set(["root", "blockquote", "listItem", "footnoteDefinition"]);

const allowedKatexTags = new Set([
  // HTML elements emitted by KaTeX (`output: "htmlAndMathml"`, `trust: false`).
  "span",
  "br",
  "a",
  // MathML elements.
  "math",
  "semantics",
  "mrow",
  "mi",
  "mn",
  "mo",
  "ms",
  "mtext",
  "mspace",
  "mpadded",
  "mphantom",
  "mstyle",
  "mfrac",
  "msqrt",
  "mroot",
  "msup",
  "msub",
  "msubsup",
  "mover",
  "munder",
  "munderover",
  "mmultiscripts",
  "mprescripts",
  "none",
  "mtable",
  "mtr",
  "mtd",
  "menclose",
  "mglyph",
  "annotation",
  // SVG elements emitted by KaTeX for stretchy delimiters, roots and arrows.
  "svg",
  "g",
  "path",
  "line",
  "rect",
  "polygon",
  "circle",
]);

const allowedKatexProperties = new Set([
  // HTML / accessibility
  "className",
  "style",
  "ariaHidden",
  "title",
  "role",
  "focusable",
  // MathML presentation
  "xmlns",
  "display",
  "encoding",
  "mathvariant",
  "mathsize",
  "mathcolor",
  "mathbackground",
  "stretchy",
  "symmetric",
  "maxsize",
  "minsize",
  "largeop",
  "movablelimits",
  "accent",
  "lspace",
  "rspace",
  "fence",
  "separator",
  "linethickness",
  "numalign",
  "denomalign",
  "bevelled",
  "width",
  "height",
  "depth",
  "voffset",
  "columnalign",
  "rowalign",
  "columnspacing",
  "rowspacing",
  "columnlines",
  "rowlines",
  "frame",
  "framespacing",
  "equalrows",
  "equalcolumns",
  "displaystyle",
  "scriptlevel",
  "rowspan",
  "columnspan",
  "notation",
  "open",
  "close",
  "separators",
  // SVG geometry
  "viewBox",
  "preserveAspectRatio",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "rx",
  "ry",
  "cx",
  "cy",
  "r",
  "points",
  "fill",
  "stroke",
  "strokeWidth",
  "transform",
]);

const unsafeKatexStylePattern = /(?:url\s*\(|expression\s*\(|@import|behavior\s*:|position\s*:)/i;

/**
 * Normalizes and validates an author-supplied URL inside a Message body.
 * Accepts only absolute `http:`, `https:`, and non-empty `mailto:` URLs; rejects everything else
 * (`javascript:`, `data:`, `vbscript:`, `file:`, relative paths, protocol-relative URLs).
 */
export function safeMessageHref(url: string): string | undefined {
  try {
    const parsed = new URL(url.trim());
    if (!allowedProtocols.has(parsed.protocol)) {
      return undefined;
    }
    if (parsed.protocol === "mailto:" && parsed.pathname.trim().length === 0) {
      return undefined;
    }
    return parsed.href;
  } catch {
    return undefined;
  }
}

/** Accepts only absolute `http:` or `https:` URLs for Markdown image links. */
function safeHttpHref(url: string): string | undefined {
  const safe = safeMessageHref(url);
  if (safe === undefined) {
    return undefined;
  }
  return safe.startsWith("http:") || safe.startsWith("https:") ? safe : undefined;
}

const messageSanitizeSchema: Schema = {
  allowComments: false,
  allowDoctypes: false,
  ancestors: defaultSchema.ancestors,
  attributes: {
    "*": [],
    a: ["href"],
    code: [["className", /^language-[a-z0-9_-]+$/i]],
    div: [["dataMath", "display"]],
    input: [["disabled", true], ["type", "checkbox"], "checked"],
    li: [["className", "task-list-item"]],
    ol: ["start", ["className", "contains-task-list"]],
    span: [["dataMath", "inline", "inline-display"]],
    td: [["align", "left", "center", "right"]],
    th: [["align", "left", "center", "right"]],
    ul: [["className", "contains-task-list"]],
  },
  clobber: [],
  protocols: {
    href: ["http", "https", "mailto"],
  },
  required: {
    input: { disabled: true, type: "checkbox" },
  },
  strip: ["script", "style"],
  tagNames: [
    "a",
    "blockquote",
    "br",
    "code",
    "del",
    "div",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "input",
    "li",
    "ol",
    "p",
    "pre",
    "s",
    "span",
    "strong",
    "sup",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "ul",
  ],
};

/** Converts every MDAST `html` node into escaped literal text so raw HTML never passes through. */
const remarkEscapeRawHtml: Plugin<[], MdastRoot> = () => (tree) => {
  visit(tree, "html", (node, index, parent) => {
    if (parent === undefined || index === undefined) {
      return;
    }
    const textNode = { type: "text" as const, value: node.value };
    if (flowParents.has(parent.type)) {
      parent.children.splice(index, 1, { type: "paragraph", children: [textNode] });
      return SKIP;
    }
    parent.children.splice(index, 1, textNode);
    return SKIP;
  });
};

function isMathNode(node: unknown): node is MathNode {
  return (
    typeof node === "object" &&
    node !== null &&
    "type" in node &&
    node.type === "math" &&
    "value" in node &&
    typeof node.value === "string"
  );
}

function isInlineMathNode(node: unknown): node is InlineMathNode {
  return (
    typeof node === "object" &&
    node !== null &&
    "type" in node &&
    node.type === "inlineMath" &&
    "value" in node &&
    typeof node.value === "string"
  );
}

function isElementContent(node: RootContent): node is ElementContent {
  return node.type !== "doctype";
}

function mapRootElements(
  tree: HastRoot,
  transform: (children: Array<ElementContent>) => Array<ElementContent>,
): void {
  const next: Array<RootContent> = [];
  for (const child of tree.children) {
    if (!isElementContent(child)) {
      next.push(child);
      continue;
    }
    next.push(...transform([child]));
  }
  tree.children = next;
}

function neutralizeImageNode(node: Element, inAnchor: boolean): ElementContent {
  const src = typeof node.properties?.src === "string" ? node.properties.src : "";
  const alt = typeof node.properties?.alt === "string" ? node.properties.alt : "";
  const safe = safeHttpHref(src);
  if (inAnchor) {
    return { type: "text", value: alt || safe || "[image]" };
  }
  if (safe !== undefined) {
    return {
      type: "element",
      tagName: "a",
      properties: { href: safe },
      children: [{ type: "text", value: alt || safe }],
    };
  }
  return { type: "text", value: alt };
}

function neutralizeImageElements(
  children: Array<ElementContent>,
  inAnchor: boolean,
): Array<ElementContent> {
  const next: Array<ElementContent> = [];
  for (const child of children) {
    if (child.type !== "element") {
      next.push(child);
      continue;
    }
    if (child.tagName === "img") {
      next.push(neutralizeImageNode(child, inAnchor));
      continue;
    }
    child.children = neutralizeImageElements(child.children, inAnchor || child.tagName === "a");
    next.push(child);
  }
  return next;
}

/** Neutralizes `<img>` nodes (from `![alt](url)` or `![alt][ref]`) into safe links or plain text. */
const rehypeNeutralizeImages: Plugin<[], HastRoot> = () => (tree) => {
  mapRootElements(tree, (children) => neutralizeImageElements(children, false));
};

/**
 * Wraps `box`, whose content may be wider than the page, so that it scrolls on its own: the keyboard
 * reaches it, `name` names it, and `scroll-sign.ts` shows on the wrapper that some is left to see.
 */
function scrolls(tagName: "div" | "span", name: string, box: Element): Element {
  box.properties = { ...box.properties, tabIndex: 0, role: "group", ariaLabel: name };
  return {
    type: "element",
    tagName,
    properties: { className: ["message-scroll"] },
    children: [box],
  };
}

function sanitizeElementLinksAndTables(children: Array<ElementContent>): Array<ElementContent> {
  const next: Array<ElementContent> = [];
  for (const child of children) {
    if (child.type !== "element") {
      next.push(child);
      continue;
    }
    child.children = sanitizeElementLinksAndTables(child.children);
    if (child.tagName === "a") {
      const rawHref = typeof child.properties?.href === "string" ? child.properties.href : "";
      const safe = safeMessageHref(rawHref);
      if (safe === undefined) {
        next.push(...child.children);
        continue;
      }
      child.properties = { href: safe, rel: [...messageLinkRelTokens] };
      next.push(child);
      continue;
    }
    if (child.tagName === "table") {
      next.push(
        scrolls("div", "Table", {
          type: "element",
          tagName: "div",
          properties: { className: ["message-table-scroll"] },
          children: [child],
        }),
      );
      continue;
    }
    if (child.tagName === "pre") {
      next.push(scrolls("div", "Code", child));
      continue;
    }
    next.push(child);
  }
  return next;
}

/** Enforces safe URL schemes + `rel` on every anchor, and lets tables and code scroll sideways. */
const rehypeEnforceLinksAndWrappers: Plugin<[], HastRoot> = () => (tree) => {
  mapRootElements(tree, sanitizeElementLinksAndTables);
};

function textOfHast(node: Element): string {
  return node.children
    .map((child) => {
      if (child.type === "text") {
        return child.value;
      }
      if (child.type === "element") {
        return textOfHast(child);
      }
      return "";
    })
    .join("");
}

function sanitizeKatexChildren(children: Array<RootContent>): Array<ElementContent> {
  const safe: Array<ElementContent> = [];
  for (const child of children) {
    if (!isElementContent(child)) {
      continue;
    }
    if (child.type === "text") {
      safe.push(child);
      continue;
    }
    if (child.type !== "element") {
      continue;
    }
    const tag = child.tagName.toLowerCase();
    if (!allowedKatexTags.has(tag)) {
      continue;
    }
    const sanitizedProperties: NonNullable<Element["properties"]> = {};
    if (child.properties !== undefined) {
      for (const [key, value] of Object.entries(child.properties)) {
        if (!allowedKatexProperties.has(key)) {
          continue;
        }
        if (key === "style" && typeof value === "string" && unsafeKatexStylePattern.test(value)) {
          continue;
        }
        sanitizedProperties[key] = value;
      }
      if (tag === "a") {
        const href =
          typeof child.properties.href === "string"
            ? safeMessageHref(child.properties.href)
            : undefined;
        if (href === undefined) {
          safe.push(...sanitizeKatexChildren(child.children));
          continue;
        }
        sanitizedProperties.href = href;
        sanitizedProperties.rel = [...messageLinkRelTokens];
      }
    } else if (tag === "a") {
      safe.push(...sanitizeKatexChildren(child.children));
      continue;
    }
    child.tagName = tag;
    child.properties = sanitizedProperties;
    child.children = sanitizeKatexChildren(child.children);
    safe.push(child);
  }
  return safe;
}

function renderKatexElement(tex: string, mode: "display" | "inline-display" | "inline"): Element {
  const displayMode = mode !== "inline";
  let children: Array<ElementContent>;
  try {
    const html = katex.renderToString(tex, {
      displayMode,
      output: "htmlAndMathml",
      throwOnError: false,
      errorColor: "var(--destructive)",
      strict: false,
      trust: false,
      maxSize: 10,
      maxExpand: 1000,
    });
    const fragment = fromHtml(html, { fragment: true });
    children = sanitizeKatexChildren(fragment.children);
  } catch {
    const fallback: Text = { type: "text", value: displayMode ? `$$${tex}$$` : `$${tex}$` };
    children = [{ type: "element", tagName: "code", properties: {}, children: [fallback] }];
  }

  if (mode === "display") {
    return scrolls("div", "Formula", {
      type: "element",
      tagName: "div",
      properties: { className: ["message-math-display"] },
      children,
    });
  }
  if (mode === "inline-display") {
    return scrolls("span", "Formula", {
      type: "element",
      tagName: "span",
      properties: { className: ["message-math-inline-display"] },
      children,
    });
  }
  return {
    type: "element",
    tagName: "span",
    properties: { className: ["message-math-inline"] },
    children,
  };
}

/** Renders math placeholder nodes with KaTeX in strict, untrusted mode. */
const rehypeRenderMath: Plugin<[], HastRoot> = () => (tree) => {
  visit(tree, "element", (node, index, parent) => {
    if (parent === undefined || index === undefined) {
      return;
    }
    const mode = node.properties?.dataMath;
    if (
      (node.tagName === "div" && mode === "display") ||
      (node.tagName === "span" && (mode === "inline" || mode === "inline-display"))
    ) {
      const tex = textOfHast(node);
      const rendered = renderKatexElement(tex, mode);
      parent.children.splice(index, 1, rendered);
      return SKIP;
    }
  });
};

const rehypeOptions: RemarkRehypeOptions = {
  allowDangerousHtml: false,
  handlers: {
    math(_state, node: unknown): Element {
      return {
        type: "element",
        tagName: "div",
        properties: { dataMath: "display" },
        children: [{ type: "text", value: isMathNode(node) ? node.value : "" }],
      };
    },
    inlineMath(_state, node: unknown): Element {
      const mathNode = isInlineMathNode(node) ? node : undefined;
      const value = mathNode?.value ?? "";
      const displayMode = mathNode?.displayMode === true;
      return {
        type: "element",
        tagName: "span",
        properties: { dataMath: displayMode ? "inline-display" : "inline" },
        children: [{ type: "text", value }],
      };
    },
  },
};

const processor = unified()
  .use(remarkParse)
  .use(remarkCurrencySafeMath)
  .use(remarkGfm, { singleTilde: false })
  .use(remarkEscapeRawHtml)
  .use(remarkRehype, rehypeOptions)
  .use(rehypeNeutralizeImages)
  .use(rehypeSanitize, messageSanitizeSchema)
  .use(rehypeEnforceLinksAndWrappers)
  .use(rehypeRenderMath)
  .use(rehypeStringify);

/**
 * Renders an Author's Message body as strictly sanitized GitHub Flavored Markdown and KaTeX math.
 * Raw HTML is escaped as literal text, images are neutralized, links are restricted to safe
 * schemes with `rel="nofollow ugc noopener noreferrer"`, and math runs with `trust: false`.
 */
export function renderMessageMarkdown(body: string): string {
  if (body.trim() === "") {
    return "";
  }
  return String(processor.processSync(body));
}

/** A node of a parsed body, as its text is read from it: Markdown, tables and math alike. */
interface TextNode {
  readonly type: string;
  readonly value?: string;
  readonly alt?: string | null;
  readonly url?: string;
  readonly checked?: boolean | null;
  readonly ordered?: boolean | null;
  readonly start?: number | null;
  readonly children?: ReadonlyArray<TextNode>;
}

/** The text of a node's inline content; `addresses` says where its links lead. */
function inlineText(node: TextNode, addresses: boolean): string {
  if (node.type === "break") {
    return "\n";
  }
  const own = node.value ?? node.alt;
  const text =
    typeof own === "string"
      ? // A line of a paragraph that ends without a break runs on, as it renders.
        node.type === "text"
        ? own.replaceAll(/\s*\n\s*/g, " ")
        : own
      : (node.children ?? []).map((child) => inlineText(child, addresses)).join("");
  return addresses && node.url !== undefined && node.url !== text && node.url !== `mailto:${text}`
    ? `${text} (${node.url})`.trimStart()
    : text;
}

function blockText(node: TextNode, addresses: boolean): string {
  const children = node.children ?? [];
  const blocks = (separator: string) =>
    children
      .map((child) => blockText(child, addresses))
      .filter((text) => text !== "")
      .join(separator);
  switch (node.type) {
    case "root":
    case "blockquote":
    case "footnoteDefinition":
      return blocks("\n\n");
    case "list":
      return children
        .map((item, index) => {
          const mark =
            typeof item.checked === "boolean"
              ? item.checked
                ? "☑"
                : "☐"
              : node.ordered === true
                ? `${(node.start ?? 1) + index}.`
                : "•";
          return `${mark} ${blockText(item, addresses)}`.trimEnd();
        })
        .join("\n");
    case "listItem":
      return blocks("\n");
    case "table":
      return blocks("\n");
    case "tableRow":
      return children.map((cell) => inlineText(cell, addresses)).join(" · ");
    case "thematicBreak":
    case "definition":
      return "";
    default:
      return inlineText(node, addresses);
  }
}

/**
 * The words of a Message body without its Markdown marks, a line for each block or item, to read or
 * compare as plain text. A link keeps its address, so that a change of it shows.
 */
export function messageText(body: string): string {
  return blockText(processor.parse(body), true);
}

/** A body and the title it gives its Message, none when it says nothing. */
interface TitledBody {
  readonly title: string | undefined;
  readonly rest: string;
}

/** The most characters of a title taken from a body. */
const titleCharacters = 120;

/**
 * A title for a Message, which has none of its own, as plain text: its first heading, else its first
 * line. `rest` is the body to show under it, without a heading it starts with, which the title
 * already says whole.
 */
export function messageTitle(body: string): TitledBody {
  const root = processor.parse(body);
  const heading = root.children.find((node) => node.type === "heading");
  const words = (heading === undefined ? blockText(root, false) : inlineText(heading, false))
    .split("\n")
    .map((line) => line.replace(/^(?:[•☐☑] )+/, "").trim())
    .find((line) => line !== "");
  if (words === undefined) {
    return { title: undefined, rest: body };
  }
  const characters = Array.from(words);
  if (characters.length > titleCharacters) {
    return { title: `${characters.slice(0, titleCharacters).join("").trimEnd()}…`, rest: body };
  }
  const end = heading?.position?.end.offset;
  const said =
    heading !== undefined &&
    heading === root.children[0] &&
    end !== undefined &&
    // The address of a link would be lost.
    inlineText(heading, true) === inlineText(heading, false) &&
    body.slice(end).trim() !== "";
  return { title: words, rest: said ? body.slice(end) : body };
}
