export interface TreeMessageInput {
  readonly id: string;
  readonly replies_to?: string | null | undefined;
  readonly supersedes?: string | null | undefined;
  readonly superseded_by?: string | null | undefined;
}

export interface MessageTreeNode<T extends TreeMessageInput> {
  readonly message: T;
  readonly revisions: Array<T>;
  readonly children: Array<MessageTreeNode<T>>;
}

export interface MessageTreeResult<T extends TreeMessageInput> {
  readonly roots: Array<MessageTreeNode<T>>;
  readonly hiddenSupersededCount: number;
}

export interface FlatTreeNode<T extends TreeMessageInput> {
  readonly node: MessageTreeNode<T>;
  readonly depth: number;
}

/**
 * Flattens a `MessageTreeNode` forest in display preorder with clamped visual depth (`0..maxDepth`)
 * so deeply nested reply chains remain readable on narrow mobile screens.
 */
export function flattenMessageTree<T extends TreeMessageInput>(
  roots: ReadonlyArray<MessageTreeNode<T>>,
  maxDepth = 3,
): Array<FlatTreeNode<T>> {
  const flat: Array<FlatTreeNode<T>> = [];
  function visit(nodes: ReadonlyArray<MessageTreeNode<T>>, depth: number): void {
    for (const node of nodes) {
      flat.push({ node, depth: Math.min(depth, maxDepth) });
      visit(node.children, depth + 1);
    }
  }
  visit(roots, 0);
  return flat;
}

/**
 * Folds superseded revisions onto their latest visible replacement while assembling a nested
 * `replies_to` conversation tree. Off-page parents remain root nodes with `replies_to` preserved,
 * and cycles in either link graph terminate safely.
 */
export function buildMessageTree<T extends TreeMessageInput>(
  messages: ReadonlyArray<T>,
): MessageTreeResult<T> {
  const byId = new Map<string, T>();
  for (const msg of messages) {
    byId.set(msg.id, msg);
  }

  const resolveLatest = (id: string): string => {
    let current = id;
    const seen = new Set<string>();
    while (!seen.has(current)) {
      seen.add(current);
      const next = byId.get(current)?.superseded_by;
      if (next === undefined || next === null || !byId.has(next)) {
        break;
      }
      current = next;
    }
    return current;
  };

  const revisionsByHead = new Map<string, Array<T>>();
  const activeMessages: Array<T> = [];
  let hiddenSupersededCount = 0;

  for (const msg of messages) {
    const headId = resolveLatest(msg.id);
    if (msg.superseded_by !== undefined && msg.superseded_by !== null && headId !== msg.id) {
      const list = revisionsByHead.get(headId) ?? [];
      list.push(msg);
      revisionsByHead.set(headId, list);
      hiddenSupersededCount += 1;
    } else {
      activeMessages.push(msg);
    }
  }

  const activeIds = new Set(activeMessages.map((msg) => msg.id));
  const childMap = new Map<string, Array<T>>();
  const initialRoots: Array<T> = [];

  for (const msg of activeMessages) {
    const rawReply = msg.replies_to;
    if (rawReply !== undefined && rawReply !== null) {
      const parentId = resolveLatest(rawReply);
      if (activeIds.has(parentId) && parentId !== msg.id) {
        const list = childMap.get(parentId) ?? [];
        list.push(msg);
        childMap.set(parentId, list);
        continue;
      }
    }
    initialRoots.push(msg);
  }

  const placed = new Set<string>();
  const toNode = (msg: T, ancestors: Set<string>): MessageTreeNode<T> => {
    placed.add(msg.id);
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(msg.id);
    const rawChildren = childMap.get(msg.id) ?? [];
    const children: Array<MessageTreeNode<T>> = [];
    for (const child of rawChildren) {
      if (!nextAncestors.has(child.id) && !placed.has(child.id)) {
        children.push(toNode(child, nextAncestors));
      }
    }
    return {
      message: msg,
      revisions: revisionsByHead.get(msg.id) ?? [],
      children,
    };
  };

  const roots = initialRoots.map((root) => toNode(root, new Set<string>()));
  for (const msg of activeMessages) {
    if (!placed.has(msg.id)) {
      roots.push(toNode(msg, new Set<string>()));
    }
  }

  return { roots, hiddenSupersededCount };
}
