const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/u;

type FenceState = { character: string; length: number };

function fenceOpen(line: string): FenceState | null {
  const match = FENCE_OPEN.exec(line);

  if (!match) return null;
  const marker = match[1] ?? "";
  const character = marker[0] ?? "`";

  if (character === "`" && match[2]?.includes("`")) return null;

  return { character, length: marker.length };
}

function fenceClose(line: string, fence: FenceState): boolean {
  const match = /^ {0,3}(`{3,}|~{3,})[\t ]*$/u.exec(line);

  if (!match) return false;
  const marker = match[1] ?? "";

  return marker[0] === fence.character && marker.length >= fence.length;
}

const ORDERED_ITEM = /^ {0,3}\d{1,9}[.)](?:[\t ]|$)/u;

function isBlank(line: string): boolean {
  return /^[\t ]*$/u.test(line);
}

/**
 * Splits markdown into top-level blocks such that rendering each block in
 * isolation matches rendering the whole document. Splits happen only at blank
 * lines that sit outside fenced code blocks and are followed by an unindented
 * line, so fences with interior blank lines and indented list/paragraph
 * continuations stay in one block. An ordered list also stays in one block, because
 * numbering comes from the item's position in its list and a split list would restart at 1.
 */
export function splitMarkdownBlocks(markdown: string): string[] {
  const lines = markdown.replaceAll(/\r\n?/gu, "\n").split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let pendingBlank: string[] = [];
  let fence: FenceState | null = null;

  const commit = () => {
    if (current.length > 0) blocks.push(current.join("\n"));
    current = [];
    pendingBlank = [];
  };

  for (const line of lines) {
    if (fence) {
      current.push(line);

      if (fenceClose(line, fence)) fence = null;
      continue;
    }

    if (isBlank(line)) {
      if (current.length > 0) pendingBlank.push(line);
      continue;
    }

    const startsUnindented = !/^[\t ]/u.test(line);

    if (pendingBlank.length > 0) {
      const continuesOrderedList =
        ORDERED_ITEM.test(line) && current[0] !== undefined && ORDERED_ITEM.test(current[0]);

      if (startsUnindented && !continuesOrderedList) commit();
      else {
        current.push(...pendingBlank);
        pendingBlank = [];
      }
    }

    current.push(line);
    fence = fenceOpen(line);
  }

  commit();

  return blocks;
}
