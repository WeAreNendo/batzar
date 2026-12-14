import {
  asciiAlphanumeric,
  asciiDigit,
  markdownLineEnding,
  markdownLineEndingOrSpace,
  markdownSpace,
} from "micromark-util-character";
import { codes } from "micromark-util-symbol";
import type {
  Code,
  Construct,
  Extension,
  State,
  Token,
  TokenizeContext,
  Tokenizer,
} from "micromark-util-types";
import type {
  CompileContext,
  Extension as FromMarkdownExtension,
  Handle,
} from "mdast-util-from-markdown";
import type { Data, Literal, Root } from "mdast";
import type { Plugin } from "unified";

/** Display math block MDAST node (`$$...$$`). */
export interface MathNode extends Literal {
  type: "math";
  data?: Data | undefined;
}

/** Inline math MDAST node (`$...$` or inline `$$...$$`). */
export interface InlineMathNode extends Literal {
  type: "inlineMath";
  displayMode?: boolean | undefined;
  data?: Data | undefined;
}

declare module "micromark-util-types" {
  interface TokenTypeMap {
    mathFlow: "mathFlow";
    mathFlowFence: "mathFlowFence";
    mathFlowFenceSequence: "mathFlowFenceSequence";
    mathFlowValue: "mathFlowValue";
    mathText: "mathText";
    mathTextDisplay: "mathTextDisplay";
    mathTextSequence: "mathTextSequence";
    mathTextData: "mathTextData";
  }
}

declare module "mdast" {
  interface BlockContentMap {
    math: MathNode;
  }
  interface RootContentMap {
    math: MathNode;
    inlineMath: InlineMathNode;
  }
  interface PhrasingContentMap {
    inlineMath: InlineMathNode;
  }
}

const nonLazyContinuation: Construct = {
  partial: true,
  tokenize: tokenizeNonLazyContinuation,
};

function tokenizeNonLazyContinuation(
  this: TokenizeContext,
  effects: Parameters<Tokenizer>[0],
  ok: State,
  nok: State,
): State {
  const self = this;
  return start;

  function start(code: Code): State | undefined {
    if (code === codes.eof) {
      return nok(code);
    }
    effects.enter("lineEnding");
    effects.consume(code);
    effects.exit("lineEnding");
    return after;
  }

  function after(code: Code): State | undefined {
    return self.parser.lazy[self.now().line] ? nok(code) : ok(code);
  }
}

function consumeSpaces(effects: Parameters<Tokenizer>[0], next: State, limit?: number): State {
  let count = 0;
  return step;

  function step(code: Code): State | undefined {
    if (markdownSpace(code) && (limit === undefined || count < limit)) {
      if (count === 0) {
        effects.enter("whitespace");
      }
      count++;
      effects.consume(code);
      return step;
    }
    if (count > 0) {
      effects.exit("whitespace");
    }
    return next(code);
  }
}

function createTokenToggle(
  effects: Parameters<Tokenizer>[0],
  tokenType: "mathFlowValue" | "mathTextData",
) {
  let open = false;
  return {
    enter() {
      if (!open) {
        effects.enter(tokenType);
        open = true;
      }
    },
    exit() {
      if (open) {
        effects.exit(tokenType);
        open = false;
      }
    },
  };
}

function consumeClosingFenceRun(
  innerEffects: Parameters<Tokenizer>[0],
  minSize: number,
  onClosed: State,
  innerNok: State,
): State {
  let size = 0;
  return start;

  function start(code: Code): State | undefined {
    if (code !== codes.dollarSign) {
      return innerNok(code);
    }
    innerEffects.enter("mathFlowFenceSequence");
    return step(code);
  }

  function step(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      size++;
      innerEffects.consume(code);
      return step;
    }
    if (size >= minSize) {
      innerEffects.exit("mathFlowFenceSequence");
      return markdownSpace(code)
        ? consumeSpaces(innerEffects, afterSpaces)(code)
        : afterSpaces(code);
    }
    return innerNok(code);
  }

  function afterSpaces(code: Code): State | undefined {
    return code === codes.eof || markdownLineEnding(code) ? onClosed(code) : innerNok(code);
  }
}

function isOpeningDelimiter(code: Code): boolean {
  return (
    code === codes.leftParenthesis ||
    code === codes.leftSquareBracket ||
    code === codes.leftCurlyBrace
  );
}

function isMathStarter(code: Code): boolean {
  return code !== codes.eof && (asciiAlphanumeric(code) || code === codes.backslash);
}

function tokenizeMathFlow(
  this: TokenizeContext,
  effects: Parameters<Tokenizer>[0],
  ok: State,
  nok: State,
): State {
  const self = this;
  const valueToken = createTokenToggle(effects, "mathFlowValue");
  let initialPrefix = 0;
  let sizeOpen = 0;
  let requireClose = false;
  let hasContent = false;
  let lineHasNonSpace = false;
  let backslashRun = 0;

  const closeLineStart: Construct = {
    partial: true,
    tokenize: tokenizeCloseLineStart,
  };

  const closeAtEndOfLine: Construct = {
    partial: true,
    tokenize: tokenizeCloseAtEndOfLine,
  };

  const atLeastOpenDollars: Construct = {
    partial: true,
    tokenize: tokenizeAtLeastOpenDollars,
  };

  return start;

  function start(code: Code): State | undefined {
    const tail = self.events.at(-1);
    initialPrefix =
      tail && tail[1].type === "linePrefix" ? tail[2].sliceSerialize(tail[1], true).length : 0;
    effects.enter("mathFlow");
    effects.enter("mathFlowFence");
    effects.enter("mathFlowFenceSequence");
    return sequenceOpen(code);
  }

  function sequenceOpen(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      sizeOpen++;
      effects.consume(code);
      return sequenceOpen;
    }
    if (sizeOpen < 2) {
      return nok(code);
    }
    effects.exit("mathFlowFenceSequence");
    return markdownSpace(code)
      ? consumeSpaces(effects, afterOpenSpaces)(code)
      : afterOpenSpaces(code);
  }

  function afterOpenSpaces(code: Code): State | undefined {
    effects.exit("mathFlowFence");
    if (code === codes.eof || markdownLineEnding(code)) {
      // Classic fenced `$$` block: safe to close at EOF if truncated (e.g. Brief excerpts).
      return self.interrupt
        ? ok(code)
        : effects.check(nonLazyContinuation, atNonLazyBreak, after)(code);
    }
    // Non-space content on the opening line (e.g. `$$E = mc^2$$` or `$$ \begin{aligned}...`):
    // require a matching closing `$$` without blank lines or trailing text on the closing line
    // so typos like `$$50` or inline equations like `$$a$$ and $$b$$` never swallow the Message.
    requireClose = true;
    lineHasNonSpace = false;
    return bodyLineChunk(code);
  }

  function rejectFenceOrConsumeDollar(code: Code): State | undefined {
    return effects.check(atLeastOpenDollars, nok, consumeSingleDollar)(code);
  }

  function consumeSingleDollar(code: Code): State | undefined {
    valueToken.enter();
    backslashRun = 0;
    hasContent = true;
    lineHasNonSpace = true;
    effects.consume(code);
    return bodyLineChunk;
  }

  function finishInlineClose(code: Code): State | undefined {
    valueToken.exit();
    if (!hasContent) {
      return nok(code);
    }
    effects.enter("mathFlowFence");
    effects.enter("mathFlowFenceSequence");
    return consumeClosingDollars(code);
  }

  function consumeClosingDollars(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      effects.consume(code);
      return consumeClosingDollars;
    }
    effects.exit("mathFlowFenceSequence");
    return markdownSpace(code)
      ? consumeSpaces(effects, finishFenceClose)(code)
      : finishFenceClose(code);
  }

  function finishFenceClose(code: Code): State | undefined {
    effects.exit("mathFlowFence");
    effects.exit("mathFlow");
    return ok(code);
  }

  function atNonLazyBreak(code: Code): State | undefined {
    return effects.attempt(closeLineStart, after, contentBefore)(code);
  }

  function contentBefore(code: Code): State | undefined {
    effects.enter("lineEnding");
    effects.consume(code);
    effects.exit("lineEnding");
    return contentStart;
  }

  function contentStart(code: Code): State | undefined {
    if (initialPrefix > 0 && markdownSpace(code)) {
      return consumeSpaces(effects, beforeBodyLine, initialPrefix)(code);
    }
    return beforeBodyLine(code);
  }

  function beforeBodyLine(code: Code): State | undefined {
    if (code === codes.eof) {
      return requireClose ? nok(code) : after(code);
    }
    if (markdownLineEnding(code)) {
      // A blank line while waiting for a required closing `$$` ends the attempt so unclosed
      // typos like `$$50 total.` never swallow subsequent paragraphs or math blocks.
      if (requireClose) {
        return nok(code);
      }
      return effects.check(nonLazyContinuation, atNonLazyBreak, after)(code);
    }
    backslashRun = 0;
    lineHasNonSpace = false;
    return bodyLineChunk(code);
  }

  function bodyLineChunk(code: Code): State | undefined {
    if (code === codes.eof) {
      valueToken.exit();
      return requireClose ? nok(code) : after(code);
    }
    if (markdownLineEnding(code)) {
      valueToken.exit();
      if (requireClose && !lineHasNonSpace) {
        return nok(code);
      }
      return effects.check(nonLazyContinuation, atNonLazyBreak, requireClose ? nok : after)(code);
    }
    if (requireClose && code === codes.dollarSign && backslashRun % 2 === 0) {
      return effects.check(closeAtEndOfLine, finishInlineClose, rejectFenceOrConsumeDollar)(code);
    }
    valueToken.enter();
    backslashRun = code === codes.backslash ? backslashRun + 1 : 0;
    if (!markdownSpace(code)) {
      hasContent = true;
      lineHasNonSpace = true;
    }
    effects.consume(code);
    return bodyLineChunk;
  }

  function after(code: Code): State | undefined {
    valueToken.exit();
    effects.exit("mathFlow");
    return ok(code);
  }

  function tokenizeCloseLineStart(
    this: TokenizeContext,
    innerEffects: Parameters<Tokenizer>[0],
    innerOk: State,
    innerNok: State,
  ): State {
    return startBefore;

    function startBefore(code: Code): State | undefined {
      innerEffects.enter("lineEnding");
      innerEffects.consume(code);
      innerEffects.exit("lineEnding");
      return startFence;
    }

    function startFence(code: Code): State | undefined {
      innerEffects.enter("mathFlowFence");
      return markdownSpace(code)
        ? consumeSpaces(innerEffects, beforeSequenceClose, 3)(code)
        : beforeSequenceClose(code);
    }

    function beforeSequenceClose(code: Code): State | undefined {
      return consumeClosingFenceRun(innerEffects, sizeOpen, finish, innerNok)(code);
    }

    function finish(code: Code): State | undefined {
      innerEffects.exit("mathFlowFence");
      return innerOk(code);
    }
  }

  function tokenizeCloseAtEndOfLine(
    this: TokenizeContext,
    innerEffects: Parameters<Tokenizer>[0],
    innerOk: State,
    innerNok: State,
  ): State {
    return consumeClosingFenceRun(innerEffects, sizeOpen, innerOk, innerNok);
  }

  function tokenizeAtLeastOpenDollars(
    this: TokenizeContext,
    innerEffects: Parameters<Tokenizer>[0],
    innerOk: State,
    innerNok: State,
  ): State {
    let size = 0;
    return startCheck;

    function startCheck(code: Code): State | undefined {
      innerEffects.enter("mathFlowFenceSequence");
      return step(code);
    }

    function step(code: Code): State | undefined {
      if (code === codes.dollarSign) {
        size++;
        innerEffects.consume(code);
        return step;
      }
      innerEffects.exit("mathFlowFenceSequence");
      return size >= sizeOpen ? innerOk(code) : innerNok(code);
    }
  }
}

function previousDollar(this: TokenizeContext, code: Code): boolean {
  if (code === codes.dollarSign) {
    return this.events.at(-1)?.[1].type === "characterEscape";
  }
  if (code !== codes.eof && asciiAlphanumeric(code)) {
    return false;
  }
  return true;
}

const exactDoubleDollarCheck: Construct = {
  partial: true,
  tokenize: tokenizeExactDoubleDollarCheck,
};

function tokenizeExactDoubleDollarCheck(
  this: TokenizeContext,
  innerEffects: Parameters<Tokenizer>[0],
  innerOk: State,
  innerNok: State,
): State {
  let size = 0;
  return start;

  function start(code: Code): State | undefined {
    innerEffects.enter("mathTextSequence");
    return step(code);
  }

  function step(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      size++;
      innerEffects.consume(code);
      return step;
    }
    innerEffects.exit("mathTextSequence");
    return size === 2 ? innerOk(code) : innerNok(code);
  }
}

function tokenizeMathText(
  this: TokenizeContext,
  effects: Parameters<Tokenizer>[0],
  ok: State,
  nok: State,
): State {
  const dataToken = createTokenToggle(effects, "mathTextData");
  let backslashRun = 0;
  let hasNonSpace = false;
  let prevCode: Code = codes.eof;

  return start;

  function start(code: Code): State | undefined {
    if (code !== codes.dollarSign) {
      return nok(code);
    }
    return effects.check(exactDoubleDollarCheck, startDouble, startSingle)(code);
  }

  function startSingle(code: Code): State | undefined {
    effects.enter("mathText");
    effects.enter("mathTextSequence");
    effects.consume(code);
    return afterSingleOpen;
  }

  function afterSingleOpen(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      // Three or more `$` (since exactDoubleDollarCheck already failed) stay literal text.
      return nok(code);
    }
    effects.exit("mathTextSequence");
    // Single-dollar inline math forbids whitespace immediately after the opening `$`.
    if (code === codes.eof || markdownLineEndingOrSpace(code)) {
      return nok(code);
    }
    return scanSingle(code);
  }

  function startDouble(code: Code): State | undefined {
    effects.enter("mathTextDisplay");
    effects.enter("mathTextSequence");
    effects.consume(code);
    return consumeSecondOpen;
  }

  function consumeSecondOpen(code: Code): State | undefined {
    effects.consume(code);
    effects.exit("mathTextSequence");
    return scanDouble;
  }

  function scanSingle(code: Code): State | undefined {
    if (code === codes.eof) {
      return nok(code);
    }
    if (code === codes.graveAccent && backslashRun % 2 === 0) {
      // Never swallow inline Markdown code spans (e.g. ``Cost $5 and `$x$` ``).
      return nok(code);
    }
    if (markdownLineEnding(code)) {
      dataToken.exit();
      effects.enter("lineEnding");
      effects.consume(code);
      effects.exit("lineEnding");
      backslashRun = 0;
      prevCode = code;
      return scanSingle;
    }
    if (code === codes.dollarSign && backslashRun % 2 === 0) {
      // Closing `$` cannot follow whitespace, precede `$`, precede an ASCII digit (`$5 and $10`),
      // or follow an opening delimiter right before a math starter (`($5) and ($\alpha$)`).
      if (!hasNonSpace || prevCode === codes.eof || markdownLineEndingOrSpace(prevCode)) {
        return nok(code);
      }
      dataToken.exit();
      effects.enter("mathTextSequence");
      effects.consume(code);
      effects.exit("mathTextSequence");
      return afterSingleClose;
    }
    dataToken.enter();
    backslashRun = code === codes.backslash ? backslashRun + 1 : 0;
    prevCode = code;
    if (!markdownLineEndingOrSpace(code)) {
      hasNonSpace = true;
    }
    effects.consume(code);
    return scanSingle;
  }

  function afterSingleClose(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      return nok(code);
    }
    if (code !== codes.eof && asciiDigit(code)) {
      return nok(code);
    }
    if (isOpeningDelimiter(prevCode) && isMathStarter(code)) {
      return nok(code);
    }
    effects.exit("mathText");
    return ok(code);
  }

  function scanDouble(code: Code): State | undefined {
    if (code === codes.eof) {
      return nok(code);
    }
    if (code === codes.graveAccent && backslashRun % 2 === 0) {
      return nok(code);
    }
    if (markdownLineEnding(code)) {
      dataToken.exit();
      effects.enter("lineEnding");
      effects.consume(code);
      effects.exit("lineEnding");
      backslashRun = 0;
      prevCode = code;
      return scanDouble;
    }
    if (code === codes.dollarSign && backslashRun % 2 === 0) {
      return effects.check(exactDoubleDollarCheck, finishDouble, consumeDollarInDouble)(code);
    }
    dataToken.enter();
    backslashRun = code === codes.backslash ? backslashRun + 1 : 0;
    prevCode = code;
    if (!markdownLineEndingOrSpace(code)) {
      hasNonSpace = true;
    }
    effects.consume(code);
    return scanDouble;
  }

  function consumeDollarInDouble(code: Code): State | undefined {
    dataToken.enter();
    backslashRun = 0;
    prevCode = code;
    hasNonSpace = true;
    effects.consume(code);
    return scanDouble;
  }

  function finishDouble(code: Code): State | undefined {
    if (!hasNonSpace) {
      return nok(code);
    }
    dataToken.exit();
    effects.enter("mathTextSequence");
    effects.consume(code);
    return consumeSecondClose;
  }

  function consumeSecondClose(code: Code): State | undefined {
    effects.consume(code);
    effects.exit("mathTextSequence");
    return afterDoubleClose;
  }

  function afterDoubleClose(code: Code): State | undefined {
    if (code === codes.dollarSign) {
      return nok(code);
    }
    if (code !== codes.eof && asciiDigit(code)) {
      return nok(code);
    }
    if (
      (isOpeningDelimiter(prevCode) || markdownLineEndingOrSpace(prevCode)) &&
      isMathStarter(code)
    ) {
      return nok(code);
    }
    effects.exit("mathTextDisplay");
    return ok(code);
  }
}

const mathFlowConstruct: Construct = {
  concrete: true,
  name: "mathFlow",
  tokenize: tokenizeMathFlow,
};

const mathTextConstruct: Construct = {
  name: "mathText",
  previous: previousDollar,
  tokenize: tokenizeMathText,
};

function enterMathFlow(this: CompileContext, token: Token): void {
  this.enter({ type: "math", value: "" }, token);
  this.buffer();
}

function exitMathFlow(this: CompileContext, token: Token): void {
  const data = this.resume();
  const top = this.stack.at(-1);
  if (top !== undefined && top.type === "math") {
    top.value = data.replaceAll(/^\r?\n|\r?\n$/g, "").trim();
  }
  this.exit(token);
}

function enterMathText(displayMode: boolean): Handle {
  return function (this: CompileContext, token: Token): void {
    this.enter({ type: "inlineMath", value: "", displayMode }, token);
    this.buffer();
  };
}

function exitMathText(this: CompileContext, token: Token): void {
  const data = this.resume();
  const top = this.stack.at(-1);
  if (top !== undefined && top.type === "inlineMath") {
    top.value = data;
  }
  this.exit(token);
}

function enterMathData(this: CompileContext, token: Token): void {
  this.enter({ type: "text", value: "" }, token);
}

function exitMathData(this: CompileContext, token: Token): void {
  const top = this.stack.at(-1);
  if (top !== undefined && top.type === "text") {
    top.value += this.sliceSerialize(token);
  }
  this.exit(token);
}

/** Micromark syntax extension supporting `$$...$$` display blocks and currency-safe `$...$` / `$$...$$` inline math. */
export function mathSyntax(): Extension {
  return {
    flow: { [codes.dollarSign]: mathFlowConstruct },
    text: { [codes.dollarSign]: mathTextConstruct },
  };
}

/** MDAST extension turning micromark math tokens into `math` and `inlineMath` nodes. */
export function mathFromMarkdown(): FromMarkdownExtension {
  return {
    canContainEols: ["mathText", "mathTextDisplay"],
    enter: {
      mathFlow: enterMathFlow,
      mathFlowValue: enterMathData,
      mathText: enterMathText(false),
      mathTextDisplay: enterMathText(true),
      mathTextData: enterMathData,
    },
    exit: {
      mathFlow: exitMathFlow,
      mathFlowValue: exitMathData,
      mathText: exitMathText,
      mathTextDisplay: exitMathText,
      mathTextData: exitMathData,
    },
  };
}

/** Remark plugin adding currency-safe inline `$...$` and display `$$...$$` math syntax. */
export const remarkCurrencySafeMath: Plugin<[], Root> = function () {
  const data = this.data();
  const micromarkExtensions = (data.micromarkExtensions ??= []);
  const fromMarkdownExtensions = (data.fromMarkdownExtensions ??= []);
  micromarkExtensions.push(mathSyntax());
  fromMarkdownExtensions.push(mathFromMarkdown());
};
