// @vitest-environment happy-dom
import { describe, expect, test } from "vite-plus/test";
import {
  messageLinkRel,
  messageText,
  messageTitle,
  renderMessageMarkdown,
  safeMessageHref,
} from "../src/lib/message-markdown.ts";

function parseHtml(html: string): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content;
}

describe("safeMessageHref", () => {
  test("accepts absolute http, https and non-empty mailto URLs", () => {
    expect(safeMessageHref("https://example.com/a?b=1#c")).toBe("https://example.com/a?b=1#c");
    expect(safeMessageHref("http://example.com")).toBe("http://example.com/");
    expect(safeMessageHref("  mailto:ada@example.test  ")).toBe("mailto:ada@example.test");
  });

  test("rejects dangerous schemes, relative URLs and empty mailto", () => {
    for (const url of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "irc://irc.example/channel",
      "//evil.test/path",
      "/account/delete",
      "#section",
      "mailto:",
      "not a url",
    ]) {
      expect(safeMessageHref(url), url).toBeUndefined();
    }
  });
});

describe("renderMessageMarkdown: GFM rendering", () => {
  test("returns empty string for blank input", () => {
    expect(renderMessageMarkdown("")).toBe("");
    expect(renderMessageMarkdown("   \n\t  ")).toBe("");
  });

  test("renders headings, emphasis, strikethrough, blockquotes, lists and rules", () => {
    const md = [
      "# Heading 1",
      "",
      "## Heading 2",
      "",
      "### Heading 3",
      "",
      "Text with **bold**, *italic*, ~~removed~~, and ~10 ms to ~20 ms latency.",
      "",
      "> Quoted finding",
      "> with second line",
      "",
      "- Bullet one",
      "  - Nested bullet",
      "3. Ordered item",
      "",
      "- [ ] Open check",
      "- [x] Done check",
      "",
      "---",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);

    expect(frag.querySelector("h1")?.textContent).toBe("Heading 1");
    expect(frag.querySelector("h2")?.textContent).toBe("Heading 2");
    expect(frag.querySelector("h3")?.textContent).toBe("Heading 3");
    expect(frag.querySelector("strong")?.textContent).toBe("bold");
    expect(frag.querySelector("em")?.textContent).toBe("italic");
    expect(frag.querySelector("del")?.textContent).toBe("removed");
    // Single tilde does not break prose latency ranges.
    expect(frag.textContent).toContain("~10 ms to ~20 ms latency.");
    expect(frag.querySelector("blockquote p")?.textContent).toContain("Quoted finding");
    expect(frag.querySelector("ul li ul li")?.textContent).toBe("Nested bullet");
    expect(frag.querySelector("ol")?.getAttribute("start")).toBe("3");
    const checkboxes = [...frag.querySelectorAll('input[type="checkbox"]')];
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]?.hasAttribute("disabled")).toBe(true);
    expect(checkboxes[0]?.hasAttribute("checked")).toBe(false);
    expect(checkboxes[1]?.hasAttribute("disabled")).toBe(true);
    expect(checkboxes[1]?.hasAttribute("checked")).toBe(true);
    expect(frag.querySelector("hr")).not.toBeNull();
  });

  test("renders GFM tables inside a horizontal scroll wrapper with column alignment", () => {
    const md = [
      "| Metric | Left | Center | Right |",
      "| --- | :--- | :---: | ---: |",
      "| p99 | alpha | beta | 42 |",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);

    const wrapper = frag.querySelector("div.message-table-scroll");
    expect(wrapper).not.toBeNull();
    const table = wrapper?.querySelector("table");
    expect(table).not.toBeNull();
    const headers = [...(table?.querySelectorAll("th") ?? [])];
    expect(headers.map((th) => th.textContent)).toEqual(["Metric", "Left", "Center", "Right"]);
    expect(headers.map((th) => th.getAttribute("align"))).toEqual([
      null,
      "left",
      "center",
      "right",
    ]);
    const cells = [...(table?.querySelectorAll("td") ?? [])];
    expect(cells.map((td) => td.textContent)).toEqual(["p99", "alpha", "beta", "42"]);
  });

  test("lets tables, code and display math scroll in a box the keyboard reaches, by its name", () => {
    const frag = parseHtml(
      renderMessageMarkdown(
        "| A |\n| --- |\n| b |\n\n```\nc\n```\n\n$$\nd\n$$\n\nIn a line $$e$$ too.",
      ),
    );
    const boxes = [...frag.querySelectorAll(".message-scroll")].map((frame) => {
      const box = frame.firstElementChild;
      return [
        box?.getAttribute("aria-label"),
        box?.getAttribute("role"),
        box?.getAttribute("tabindex"),
      ];
    });
    expect(boxes).toEqual(
      ["Table", "Code", "Formula", "Formula"].map((name) => [name, "group", "0"]),
    );
    expect(frag.querySelector("p div")).toBeNull();
  });

  test("renders inline code and fenced code blocks without interpreting inner HTML or math", () => {
    const md = [
      "Run `const total = '$5 and $x$'` first.",
      "",
      "```ts",
      'const msg = "<script>alert(1)</script> $E=mc^2$";',
      "```",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);

    expect(frag.querySelector("p code")?.textContent).toBe("const total = '$5 and $x$'");
    const preCode = frag.querySelector("pre code.language-ts");
    expect(preCode).not.toBeNull();
    expect(preCode?.textContent).toContain("<script>alert(1)</script> $E=mc^2$");
    expect(frag.querySelector("script")).toBeNull();
    expect(frag.querySelector(".katex")).toBeNull();
  });

  test("renders links with safe schemes and rel=nofollow ugc noopener noreferrer", () => {
    const md = [
      "See [Spec](https://example.com/spec), <http://example.org/test>,",
      "https://batzar.io/docs and [Owner](mailto:ada@example.test).",
      "",
      "[ref]: https://example.com/ref",
      "Also [Ref link][ref].",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);
    const anchors = [...frag.querySelectorAll("a")];

    expect(anchors.map((a) => a.getAttribute("href"))).toEqual([
      "https://example.com/spec",
      "http://example.org/test",
      "https://batzar.io/docs",
      "mailto:ada@example.test",
      "https://example.com/ref",
    ]);
    for (const anchor of anchors) {
      expect(anchor.getAttribute("rel")).toBe(messageLinkRel);
    }
  });
});

describe("renderMessageMarkdown: math and currency handling", () => {
  test("renders inline $...$ math with KaTeX HTML and MathML", () => {
    const html = renderMessageMarkdown(
      String.raw`Energy $E = mc^2$, indexed $a_1 + a_2 = b_3$, product $x * y$, order $x < y$ and $n$th root $\sqrt{x^2 + y^2}$.`,
    );
    const frag = parseHtml(html);

    const inlines = [...frag.querySelectorAll("span.message-math-inline")];
    expect(inlines).toHaveLength(6);
    for (const span of inlines) {
      expect(span.querySelector(".katex")).not.toBeNull();
      expect(span.querySelector(".katex-mathml math")).not.toBeNull();
      expect(span.querySelector(".katex-error")).toBeNull();
    }
    // Underscores and asterisks inside math are not turned into <em>.
    expect(frag.querySelector("em")).toBeNull();
  });

  test("renders escaped dollar inside math and backslash before math", () => {
    const html = renderMessageMarkdown(String.raw`Price math $\text{\$5}$ and literal \\$x$.`);
    const frag = parseHtml(html);
    const inlines = [...frag.querySelectorAll("span.message-math-inline")];
    expect(inlines).toHaveLength(2);
    expect(inlines[0]?.querySelector(".katex-error")).toBeNull();
    expect(frag.textContent).toContain("\\");
  });

  test("renders display $$...$$ math in fenced, single-line, inline, blockquote and list contexts", () => {
    const md = [
      "$$",
      String.raw`\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}`,
      "$$",
      "",
      "$$E = mc^2$$",
      "",
      String.raw`$$ \begin{aligned}`,
      String.raw`a &= b + c \\`,
      "d &= e + f",
      String.raw`\end{aligned} $$`,
      "",
      String.raw`Inline display $$\sum_{i=1}^n i$$ inside prose.`,
      "",
      "> $$",
      String.raw`> \alpha + \beta = \gamma`,
      "> $$",
      "",
      "- $$",
      String.raw`  \det(A) \neq 0`,
      "  $$",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);

    const blocks = [...frag.querySelectorAll("div.message-math-display")];
    expect(blocks).toHaveLength(5);
    for (const block of blocks) {
      expect(block.querySelector(".katex-display")).not.toBeNull();
      expect(block.querySelector(".katex-mathml math")).not.toBeNull();
      expect(block.querySelector(".katex-error")).toBeNull();
    }
    expect(frag.querySelector("blockquote div.message-math-display")).not.toBeNull();
    expect(frag.querySelector("li div.message-math-display")).not.toBeNull();

    const inlineDisplay = frag.querySelector("p span.message-math-inline-display");
    expect(inlineDisplay).not.toBeNull();
    expect(inlineDisplay?.querySelector(".katex-display")).not.toBeNull();
  });

  test("handles mid-line $$...$$ equations, multiple inline display expressions and unclosed $$ typos", () => {
    const midLine = renderMessageMarkdown("$$E = mc^2$$ where $E$ is energy.\n\n$$F = ma$$");
    const midLineFrag = parseHtml(midLine);
    expect(midLineFrag.querySelectorAll("span.message-math-inline-display")).toHaveLength(1);
    expect(midLineFrag.querySelectorAll("span.message-math-inline")).toHaveLength(1);
    expect(midLineFrag.querySelectorAll("div.message-math-display")).toHaveLength(1);
    expect(midLineFrag.querySelector(".katex-error")).toBeNull();
    expect(midLineFrag.textContent).toContain("where");

    const pair = renderMessageMarkdown("$$a$$ and $$b$$");
    const pairFrag = parseHtml(pair);
    expect(pairFrag.querySelectorAll("span.message-math-inline-display")).toHaveLength(2);
    expect(pairFrag.querySelectorAll("div.message-math-display")).toHaveLength(0);
    expect(pairFrag.querySelector(".katex-error")).toBeNull();

    const typoBeforeBlock = renderMessageMarkdown("$$50 total.\n\nSome prose.\n\n$$\nx = 1\n$$");
    const typoFrag = parseHtml(typoBeforeBlock);
    expect(typoFrag.querySelectorAll("div.message-math-display")).toHaveLength(1);
    expect(typoFrag.querySelector(".katex-error")).toBeNull();
    expect(typoFrag.textContent).toContain("$$50 total.");
    expect(typoFrag.textContent).toContain("Some prose.");
  });

  test("preserves currency prose like $5 and $10 without math formatting", () => {
    const cases = [
      "It costs $5 and $10.",
      "Range is $5-$10 or $5/$10.",
      "Prices: $5,$10,$20.",
      "From $5.00 to $10.00 per month.",
      "5$ and 10$ in postfix.",
      "Environment foo$bar$baz should stay literal.",
      "Spaces around $ x $ are not inline math.",
      String.raw`Escaped \$x\$ stays literal.`,
      "Single unclosed $50 stays literal.",
      "Unclosed $$50 does not swallow the paragraph.",
      "Costs $$50 and $$100 per cluster.",
      "Line 1 is $5\nLine 2 is $10.",
    ];

    for (const prose of cases) {
      const html = renderMessageMarkdown(prose);
      const frag = parseHtml(html);
      expect(frag.querySelector(".katex"), prose).toBeNull();
      expect(frag.querySelector("math"), prose).toBeNull();
    }

    expect(parseHtml(renderMessageMarkdown("It costs $5 and $10.")).textContent?.trim()).toBe(
      "It costs $5 and $10.",
    );
    expect(
      parseHtml(
        renderMessageMarkdown(String.raw`Escaped \$x\$ stays literal.`),
      ).textContent?.trim(),
    ).toBe("Escaped $x$ stays literal.");
  });

  test("handles currency mixed with inline math on the same line", () => {
    const html1 = renderMessageMarkdown("It costs $5 for $x$ units and $10 for $y$ units.");
    const frag1 = parseHtml(html1);
    expect(frag1.querySelectorAll("span.message-math-inline")).toHaveLength(2);
    expect(frag1.textContent).toContain("$5 for");
    expect(frag1.textContent).toContain("and $10 for");

    const html2 = renderMessageMarkdown("Compare ($5) and ($x$) at ($10).");
    const frag2 = parseHtml(html2);
    expect(frag2.querySelectorAll("span.message-math-inline")).toHaveLength(1);
    expect(frag2.textContent).toContain("($5)");
    expect(frag2.textContent).toContain("($10)");

    const html3 = renderMessageMarkdown(
      String.raw`Compare ($5) and ($\alpha$), plus [$5] and [$x$] and [$10] and [$\beta$].`,
    );
    const frag3 = parseHtml(html3);
    expect(frag3.querySelectorAll("span.message-math-inline")).toHaveLength(3);
    expect(frag3.querySelector(".katex-error")).toBeNull();
    expect(frag3.textContent).toContain("($5)");
    expect(frag3.textContent).toContain("[$5]");
    expect(frag3.textContent).toContain("[$10]");

    const html4 = renderMessageMarkdown("Cost $5 and `$x$`; run `echo $USER` for $y$.");
    const frag4 = parseHtml(html4);
    expect(frag4.querySelectorAll("span.message-math-inline")).toHaveLength(1);
    expect([...frag4.querySelectorAll("code")].map((code) => code.textContent)).toEqual([
      "$x$",
      "echo $USER",
    ]);
    expect(frag4.textContent).toContain("Cost $5 and");

    const html5 = renderMessageMarkdown(String.raw`Grave accent $\`{e} = e$ still renders.`);
    const frag5 = parseHtml(html5);
    expect(frag5.querySelectorAll("span.message-math-inline")).toHaveLength(1);
    expect(frag5.querySelector(".katex-error")).toBeNull();

    const html6 = renderMessageMarkdown(
      String.raw`Stretchy roots $\sqrt{x^2 + y^2}$, wide hat $\widehat{abc}$, and matrix $\begin{pmatrix} a & b \\ c & d \end{pmatrix}$.`,
    );
    const frag6 = parseHtml(html6);
    expect(frag6.querySelectorAll("span.message-math-inline")).toHaveLength(3);
    expect(frag6.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
    expect(frag6.querySelector(".katex-error")).toBeNull();
  });

  test("handles malformed or truncated LaTeX and expansion bombs safely without throwing", () => {
    const truncated = renderMessageMarkdown("$$\n\\frac{1}{2");
    expect(parseHtml(truncated).querySelector("div.message-math-display")).not.toBeNull();

    const invalid = renderMessageMarkdown(String.raw`$\frac{1$`);
    expect(parseHtml(invalid).querySelector(".katex-error")).not.toBeNull();

    const bomb = renderMessageMarkdown(String.raw`$\def\a{\a\a}\a$`);
    expect(parseHtml(bomb).querySelector(".katex-error")).not.toBeNull();
  });
});

describe("renderMessageMarkdown: XSS and sanitization hardening", () => {
  test("escapes raw HTML tags and comments instead of passing them through", () => {
    const payloads = [
      "<script>alert(1)</script>",
      "Inline <script>alert(1)</script> test",
      'Use Vite. <img src=x onerror="alert(2)">',
      '<iframe src="https://evil.test"></iframe>',
      "<svg onload=alert(1)></svg>",
      "<svg><script>alert(1)</script></svg>",
      "<details open ontoggle=alert(1)>x</details>",
      '<div onclick="alert(1)" style="position:fixed;inset:0">overlay</div>',
      "<style>body{display:none}</style>",
      "<!-- <script>alert(1)</script> -->",
      "We ship <em>Vite</em>.",
    ];

    for (const payload of payloads) {
      const html = renderMessageMarkdown(payload);
      const frag = parseHtml(html);

      for (const forbidden of ["script", "img", "iframe", "svg", "details", "div", "style", "em"]) {
        expect(frag.querySelector(forbidden), `${payload} -> ${forbidden}`).toBeNull();
      }
      expect(html).not.toContain("<!--");
      expect(frag.textContent).toContain(
        payload.includes("Vite.") ? "<img" : payload.includes("<em>") ? "<em>" : "<",
      );
    }
  });

  test("neutralizes unsafe URL schemes in links and reference links", () => {
    const md = [
      "[js](javascript:alert(1))",
      "[JS](JAVASCRIPT:alert(1))",
      "[tab](java&#x09;script:alert(1))",
      "[ent](&#106;avascript:alert(1))",
      "[data](data:text/html,<script>alert(1)</script>)",
      "[vbs](vbscript:msgbox(1))",
      "[file](file:///etc/passwd)",
      "[rel](/account/delete)",
      "[proto](//evil.test/steal)",
      "[ref][bad]",
      "",
      "[bad]: javascript:alert(2)",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);
    expect(frag.querySelectorAll("a")).toHaveLength(0);
    expect(html.toLowerCase()).not.toContain("href=");
    expect(frag.textContent).toContain("js");
    expect(frag.textContent).toContain("data");
    expect(frag.textContent).toContain("ref");
  });

  test("neutralizes all img elements from Markdown image syntax into safe links or text", () => {
    const md = [
      "![chart](https://example.com/chart.png)",
      "![xss](javascript:alert(1))",
      "![svg](data:image/svg+xml,<svg onload=alert(1)>)",
      "[![badge](https://img.example/a.svg)](https://ci.example/1)",
      "[![](https://img.example/a.png)](https://ci.example/2)",
      "[![](javascript:alert(1))](https://ci.example/3)",
      "![ref][badimg]",
      "",
      "[badimg]: data:text/html,<script>alert(1)</script>",
    ].join("\n");

    const html = renderMessageMarkdown(md);
    const frag = parseHtml(html);
    expect(frag.querySelectorAll("img")).toHaveLength(0);
    const anchors = [...frag.querySelectorAll("a")];
    expect(anchors.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["https://example.com/chart.png", "chart"],
      ["https://ci.example/1", "badge"],
      ["https://ci.example/2", "https://img.example/a.png"],
      ["https://ci.example/3", "[image]"],
    ]);
    for (const anchor of anchors) {
      expect(anchor.getAttribute("rel")).toBe(messageLinkRel);
      expect(anchor.querySelector("a")).toBeNull();
    }
  });

  test(
    String.raw`disables untrusted KaTeX commands like \href, \url, \htmlStyle and \includegraphics`,
    () => {
      const md = [
        String.raw`$\href{javascript:alert(1)}{click}$`,
        String.raw`$\url{https://evil.test}$`,
        String.raw`$\htmlClass{fixed-overlay}{x}$`,
        String.raw`$\htmlId{clobber}{x}$`,
        String.raw`$\htmlStyle{position:fixed}{x}$`,
        String.raw`$\includegraphics{https://evil.test/pixel.png}$`,
      ].join("\n\n");

      const html = renderMessageMarkdown(md);
      const frag = parseHtml(html);
      expect(frag.querySelector("a")).toBeNull();
      expect(frag.querySelector("img")).toBeNull();
      expect(frag.querySelector(".fixed-overlay")).toBeNull();
      expect(frag.querySelector("#clobber")).toBeNull();
      expect(frag.querySelector('[style*="position:fixed"]')).toBeNull();
      for (const el of frag.querySelectorAll("*")) {
        expect(el.getAttribute("style") ?? "").not.toContain("position");
      }
    },
  );

  test("enforces structural DOM security invariants across combined Markdown, math and XSS inputs", () => {
    const combined = [
      "# Report",
      "",
      'Text <script>alert(1)</script> <img src=x onerror="alert(2)"> <iframe src="https://evil.test"></iframe>',
      "",
      "Math $E=mc^2$ and currency $5 and $10 and [bad](javascript:alert(3)) and [ok](https://example.com).",
      "",
      "Footnote[^1] stays safe without internal fragment links.",
      "",
      "[^1]: Footnote body with [mail](mailto:ada@example.test).",
      "",
      "$$",
      String.raw`\sum_{i=1}^n x_i^2`,
      "$$",
    ].join("\n");

    const frag = parseHtml(renderMessageMarkdown(combined));
    const forbidden = new Set([
      "SCRIPT",
      "IFRAME",
      "OBJECT",
      "EMBED",
      "IMG",
      "STYLE",
      "FORM",
      "TEXTAREA",
      "SELECT",
      "BUTTON",
    ]);
    expect(frag.querySelector("sup")?.textContent).toBe("1");
    for (const el of frag.querySelectorAll("*")) {
      expect(forbidden.has(el.tagName), el.tagName).toBe(false);
      expect(el.hasAttribute("id"), `${el.tagName}#${el.getAttribute("id")}`).toBe(false);
      for (const attr of el.attributes) {
        expect(attr.name.toLowerCase().startsWith("on"), attr.name).toBe(false);
      }
    }
    const anchors = [...frag.querySelectorAll("a")];
    expect(anchors.map((a) => a.getAttribute("href"))).toEqual([
      "https://example.com/",
      "mailto:ada@example.test",
    ]);
    for (const anchor of anchors) {
      expect(anchor.getAttribute("rel")).toBe(messageLinkRel);
    }
  });
});

describe("messageText", () => {
  test("keeps the words of every kind of block, without a Markdown mark", () => {
    const body = [
      "## Pool *sizing*",
      "",
      "Set `max = 24` for **$5**, see [the report](https://example.com/r) or <https://example.com>.",
      "This line runs on.",
      "",
      "- one",
      "  1. nested",
      "- [x] done",
      "",
      "> quoted",
      "",
      "| A | B |",
      "| --- | --- |",
      "| 1 | `2` |",
      "",
      "---",
      "",
      "```ts",
      "const a = 1;",
      "```",
      "",
      "Raw <b>HTML</b> and $x^2$.",
    ].join("\n");
    expect(messageText(body)).toBe(
      [
        "Pool sizing",
        "Set max = 24 for $5, see the report (https://example.com/r) or https://example.com. This line runs on.",
        "• one\n1. nested\n☑ done",
        "quoted",
        "A · B\n1 · 2",
        "const a = 1;",
        "Raw <b>HTML</b> and x^2.",
      ].join("\n\n"),
    );
  });
});

describe("messageTitle", () => {
  test("takes the first heading, and leaves it out of the rest when the body starts with it", () => {
    expect(messageTitle("### Pool `sizing`\n\nIt holds.")).toEqual({
      title: "Pool sizing",
      rest: "\n\nIt holds.",
    });
    const later = "It holds.\n\n# Why";
    expect(messageTitle(later)).toEqual({ title: "Why", rest: later });
    // Nothing would be left, or the address of a link would be lost.
    expect(messageTitle("# Alone")).toEqual({ title: "Alone", rest: "# Alone" });
    const linked = "# See [it](https://example.com)\n\nNow.";
    expect(messageTitle(linked)).toEqual({ title: "See it", rest: linked });
  });

  test("else takes the first line, cut by characters", () => {
    const body = "- **Keep** it\n- short";
    expect(messageTitle(body)).toEqual({ title: "Keep it", rest: body });
    const long = "é".repeat(200);
    expect(messageTitle(long)).toEqual({ title: `${"é".repeat(120)}…`, rest: long });
    expect(messageTitle(" \n")).toEqual({ title: undefined, rest: " \n" });
  });
});
