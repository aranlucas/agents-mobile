import { describe, expect, it } from "vitest";

import { splitMarkdownBlocks } from "@/native-markdown/blocks";

describe("splitMarkdownBlocks", () => {
  it("keeps fenced code with interior blank lines together", () => {
    expect(
      splitMarkdownBlocks("Before\n\n```ts\nconst one = 1;\n\nconst two = 2;\n```\n\nAfter"),
    ).toEqual(["Before", "```ts\nconst one = 1;\n\nconst two = 2;\n```", "After"]);
  });

  it("keeps an unclosed fence as the final block", () => {
    expect(splitMarkdownBlocks("Before\n\n```ts\nconst one = 1;\n\nstill code")).toEqual([
      "Before",
      "```ts\nconst one = 1;\n\nstill code",
    ]);
  });

  it("supports tilde fences", () => {
    expect(splitMarkdownBlocks("~~~sh\necho one\n\necho two\n~~~\n\nAfter")).toEqual([
      "~~~sh\necho one\n\necho two\n~~~",
      "After",
    ]);
  });

  it("keeps indented list continuations with their list item", () => {
    expect(splitMarkdownBlocks("- Item\n\n  Continued details\n\nNext paragraph")).toEqual([
      "- Item\n\n  Continued details",
      "Next paragraph",
    ]);
  });

  it("keeps a loose ordered list in one block so every item keeps its position", () => {
    expect(splitMarkdownBlocks("1. One\n\n1. Two\n\n1. Three\n\nAfter")).toEqual([
      "1. One\n\n1. Two\n\n1. Three",
      "After",
    ]);
  });

  it("normalizes CRLF input", () => {
    expect(splitMarkdownBlocks("First\r\n\r\nSecond\r\nline")).toEqual(["First", "Second\nline"]);
  });
});
