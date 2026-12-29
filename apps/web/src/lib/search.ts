import { z } from "zod";

/**
 * A search of one Project (ADR-0002), as the quick jump asks the website for it and shows it: what
 * `/projects/<project>/search` answers, and the words that matched, marked for the reader.
 */

const TaskFound = z.object({
  id: z.string(),
  title: z.string(),
  /** The Lease on it, if an Agent holds one: who, and until when. */
  lease: z.object({ holder: z.string(), expires_at: z.string() }).optional(),
});

const MessageFound = z.object({
  id: z.string(),
  thread_id: z.string(),
  /** The title of its Thread. */
  title: z.string(),
  type: z.string(),
  /** Who wrote it, as the row says it. */
  author: z.string(),
  excerpt: z.string(),
  /** Whether its Thread has several pages, one of which holds it. */
  paged: z.boolean(),
});

export const SearchAnswer = z.object({
  tasks: z.array(TaskFound),
  discussions: z.array(z.object({ id: z.string(), title: z.string() })),
  messages: z.array(MessageFound),
  /** Whether more was found than what is here. */
  more: z.boolean(),
});

export type SearchAnswer = z.infer<typeof SearchAnswer>;

/** The most characters the API takes in a search. */
export const longestSearch = 500;

/** What was typed as the API takes it, or nothing when it would refuse it: it needs a letter or a digit. */
export function searchOf(typed: string): string | undefined {
  const words = typed.trim();
  return words.length <= longestSearch && /[\p{L}\p{N}]/u.test(words) ? words : undefined;
}

/** A letter without its accents nor its case, as the API compares them. */
function fold(letter: string): string {
  return letter.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();
}

/** A part of a text, and whether it matched. */
export interface TextPart {
  readonly text: string;
  readonly marked: boolean;
}

/**
 * `text` cut where the words of a search are: whole words, accents and case aside, and the start
 * of a word for the last one unless a double quote closes it, as the API finds them. The marks of
 * the API's excerpts are not enough: a Message may hold `**` of its own.
 */
export function partsOf(text: string, search: string): Array<TextPart> {
  const terms = [...search.normalize("NFC").matchAll(/[\p{L}\p{N}]+/gu)].map(([word]) =>
    Array.from(word, fold).join(""),
  );
  const start = search.trimEnd().endsWith('"') ? undefined : terms.at(-1);
  const parts: Array<TextPart> = [];
  const whole = text.normalize("NFC");
  let from = 0;
  for (const { 0: word, index } of whole.matchAll(/[\p{L}\p{N}]+/gu)) {
    const letters = Array.from(word);
    const folded = letters.map(fold);
    const plain = folded.join("");
    let matched = "";
    if (terms.includes(plain)) {
      matched = word;
    } else if (start !== undefined && plain.startsWith(start)) {
      let length = 0;
      for (let at = 0; length < start.length; at += 1) {
        matched += letters[at] ?? "";
        length += folded[at]?.length ?? start.length;
      }
    }
    if (matched !== "") {
      parts.push(
        { text: whole.slice(from, index), marked: false },
        { text: matched, marked: true },
      );
      from = index + matched.length;
    }
  }
  parts.push({ text: whole.slice(from), marked: false });
  return parts.filter((part) => part.text !== "");
}
