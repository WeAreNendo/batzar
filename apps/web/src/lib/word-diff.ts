/** A run of a word diff: text both versions share, or text only the old or the new one has. */
export interface DiffPart {
  readonly kind: "same" | "removed" | "added";
  readonly text: string;
}

/**
 * Past this many cells of the table that matches words, the two texts are shown as replaced whole
 * rather than compared: two excerpts of the Brief, 1,000 characters each, stay well below it.
 */
const maxCells = 400_000;

/** The words of a text, each run of spaces a word of its own, so that joined they give it back. */
function wordsOf(text: string): Array<string> {
  return text.split(/(\s+)/).filter((word) => word !== "");
}

/**
 * The changes from `before` to `after`, word by word: the longest run of words they share is kept,
 * what only `before` has is removed, what only `after` has is added. Joined, the `same` and
 * `removed` parts give `before` back, and the `same` and `added` parts give `after`.
 */
export function wordDiff(before: string, after: string): Array<DiffPart> {
  const old = wordsOf(before);
  const next = wordsOf(after);
  if (old.length * next.length > maxCells) {
    return merged([
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ]);
  }
  // shared[i][j]: how many words old[i..] and next[j..] share, in order.
  const width = next.length + 1;
  const shared = new Uint32Array((old.length + 1) * width);
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      shared[i * width + j] =
        old[i] === next[j]
          ? (shared[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(shared[(i + 1) * width + j] ?? 0, shared[i * width + j + 1] ?? 0);
    }
  }
  const parts: Array<DiffPart> = [];
  let i = 0;
  let j = 0;
  while (i < old.length || j < next.length) {
    if (i < old.length && j < next.length && old[i] === next[j]) {
      parts.push({ kind: "same", text: old[i] ?? "" });
      i++;
      j++;
    } else if (
      j < next.length &&
      (i === old.length || (shared[i * width + j + 1] ?? 0) >= (shared[(i + 1) * width + j] ?? 0))
    ) {
      parts.push({ kind: "added", text: next[j] ?? "" });
      j++;
    } else {
      parts.push({ kind: "removed", text: old[i] ?? "" });
      i++;
    }
  }
  return merged(parts);
}

/**
 * The parts with each run of one kind joined, and a space shared between two changes counted as
 * changed, so that a phrase replaced reads as one removal and one addition.
 */
function merged(parts: ReadonlyArray<DiffPart>): Array<DiffPart> {
  const absorbed = parts.flatMap((part, index): Array<DiffPart> => {
    const before = parts[index - 1];
    const after = parts[index + 1];
    const between =
      part.kind === "same" &&
      part.text.trim() === "" &&
      before !== undefined &&
      after !== undefined &&
      before.kind !== "same" &&
      after.kind !== "same";
    return between
      ? [
          { kind: "removed", text: part.text },
          { kind: "added", text: part.text },
        ]
      : [part];
  });
  const out: Array<DiffPart> = [];
  let changes: Array<DiffPart> = [];
  const flush = () => {
    for (const kind of ["removed", "added"] as const) {
      const text = changes
        .filter((part) => part.kind === kind)
        .map((part) => part.text)
        .join("");
      if (text !== "") {
        out.push({ kind, text });
      }
    }
    changes = [];
  };
  for (const part of absorbed) {
    if (part.kind === "same") {
      flush();
      const last = out.at(-1);
      if (last?.kind === "same") {
        out[out.length - 1] = { kind: "same", text: last.text + part.text };
      } else {
        out.push(part);
      }
    } else {
      changes.push(part);
    }
  }
  flush();
  return out;
}
