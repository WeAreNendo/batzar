import { describe, expect, test } from "vite-plus/test";
import { wordDiff } from "../src/lib/word-diff.ts";

/** The text of the parts of one side, joined. */
function side(parts: ReturnType<typeof wordDiff>, kind: "removed" | "added"): string {
  return parts
    .filter((part) => part.kind === "same" || part.kind === kind)
    .map((part) => part.text)
    .join("");
}

describe("wordDiff", () => {
  test("keeps the words both texts share and marks a word replaced", () => {
    expect(wordDiff("We ship Vite 7 today.", "We ship Vite 8 today.")).toEqual([
      { kind: "same", text: "We ship Vite " },
      { kind: "removed", text: "7" },
      { kind: "added", text: "8" },
      { kind: "same", text: " today." },
    ]);
  });

  test("reads a phrase replaced as one removal and one addition", () => {
    expect(wordDiff("Cache it for 30 s.", "Keep it uncached now.")).toEqual([
      { kind: "removed", text: "Cache" },
      { kind: "added", text: "Keep" },
      { kind: "same", text: " it " },
      { kind: "removed", text: "for 30 s." },
      { kind: "added", text: "uncached now." },
    ]);
  });

  test("gives back each text from its parts, whatever changed", () => {
    const pairs = [
      ["", "Something new."],
      ["Something old.", ""],
      ["a b c d", "a  c\nd e"],
      ["Same.", "Same."],
    ] as const;
    for (const [before, after] of pairs) {
      const parts = wordDiff(before, after);
      expect(side(parts, "removed")).toBe(before);
      expect(side(parts, "added")).toBe(after);
    }
    expect(wordDiff("Same.", "Same.")).toEqual([{ kind: "same", text: "Same." }]);
  });

  test("shows two texts too long to compare as replaced whole", () => {
    const before = "a ".repeat(1000);
    const after = "b ".repeat(1000);
    expect(wordDiff(before, after)).toEqual([
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ]);
  });
});
