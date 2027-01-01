import { z } from "zod";
import type { ReactElement, ReactNode } from "react";
import { isValidElement } from "react";
import { ActivityIndicator, Linking, Text } from "react-native";
import type { ASTNode } from "react-native-markdown-display";
import { describe, expect, it, vi } from "vitest";

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { NativeMarkdown } from "@/native-markdown";
import { render } from "../render";
import { markdownRules } from "@/native-markdown/rules";

describe("NativeMarkdown table rendering", () => {
  it("wraps tables in a nested horizontal scroll view", () => {
    const node = astNode("table", "table-1", "");

    const result = markdownRules.table?.(node, ["table contents"], [], {
      tableScroller: {},
      _VIEW_SAFE_table: {},
    });

    const table = elementWithProps(
      result,
      z.object({
        children: reactElement,
        horizontal: z.boolean(),
        nestedScrollEnabled: z.boolean(),
        style: z.array(z.unknown()),
      }),
    );

    expect(table.type).toBe("ScrollView");
    expect(table.props.horizontal).toBe(true);
    expect(table.props.nestedScrollEnabled).toBe(true);
    expect(table.props.style).toContainEqual({ flexGrow: 0 });
    expect(table.props.children.type).toBe("View");
  });

  it("sizes each column consistently from its widest content", () => {
    const shortHeader = astNode("th", "short-header", "Item");
    const wideHeader = astNode("th", "wide-header", "Notes");
    const shortCell = astNode("td", "short-cell", "Milk");

    const wideCell = astNode(
      "td",
      "wide-cell",
      "A much longer description that needs additional column width",
    );

    const headerRow = astNode("tr", "header-row", "", [shortHeader, wideHeader]);
    const bodyRow = astNode("tr", "body-row", "", [shortCell, wideCell]);
    const head = astNode("thead", "head", "", [headerRow]);
    const body = astNode("tbody", "body", "", [bodyRow]);
    const tableNode = astNode("table", "table", "", [head, body]);
    const styles = { _VIEW_SAFE_th: {}, _VIEW_SAFE_td: {} };

    const header = markdownRules.th?.(shortHeader, ["Item"], [headerRow, head, tableNode], styles);
    const cell = markdownRules.td?.(shortCell, ["Milk"], [bodyRow, body, tableNode], styles);
    const wide = markdownRules.td?.(wideCell, ["Description"], [bodyRow, body, tableNode], styles);
    const headerDimensions = cellDimensions(header);
    const cellDimensionsValue = cellDimensions(cell);
    const wideDimensions = cellDimensions(wide);

    expect(headerDimensions).toEqual(cellDimensionsValue);
    expect(headerDimensions.minWidth).toBeGreaterThanOrEqual(112);
    expect(wideDimensions.minWidth).toBeGreaterThan(z.number().parse(headerDimensions.minWidth));
    expect(wideDimensions.flexShrink).toBe(0);
  });

  it("honors GFM column alignment on cells", () => {
    const centered = astNode("td", "centered", "Qty", [], { style: "text-align:center" });
    const righted = astNode("td", "righted", "9.99", [], { style: "text-align:right" });
    const plain = astNode("td", "plain", "Milk");
    const row = astNode("tr", "row", "", [centered, righted, plain]);
    const body = astNode("tbody", "body", "", [row]);
    const tableNode = astNode("table", "table", "", [body]);
    const styles = { _VIEW_SAFE_td: {} };

    const centeredCell = markdownRules.td?.(centered, [], [row, body, tableNode], styles);
    const rightCell = markdownRules.td?.(righted, [], [row, body, tableNode], styles);
    const plainCell = markdownRules.td?.(plain, [], [row, body, tableNode], styles);

    expect(cellDimensions(centeredCell).alignItems).toBe("center");
    expect(cellDimensions(rightCell).alignItems).toBe("flex-end");
    expect(cellDimensions(plainCell).alignItems).toBeUndefined();
  });

  it("drops the bottom border on the table's last row", () => {
    const headerRow = astNode("tr", "header-row", "");
    const firstRow = astNode("tr", "first-row", "");
    const lastRow = astNode("tr", "last-row", "");
    const head = astNode("thead", "head", "", [headerRow]);
    const body = astNode("tbody", "body", "", [firstRow, lastRow]);
    const tableNode = astNode("table", "table", "", [head, body]);
    const styles = { _VIEW_SAFE_tr: {} };

    const first = elementWithProps(
      markdownRules.tr?.(firstRow, [], [body, tableNode], styles),
      z.object({ style: z.array(z.unknown()) }),
    );

    const last = elementWithProps(
      markdownRules.tr?.(lastRow, [], [body, tableNode], styles),
      z.object({ style: z.array(z.unknown()) }),
    );

    expect(first.props.style[1]).toBeFalsy();
    expect(last.props.style[1]).toEqual({ borderBottomWidth: 0 });
  });

  it("widens columns for emoji and CJK content", () => {
    const styles = { _VIEW_SAFE_td: {} };

    const ascii = buildTable("apples and pears jam", "ascii");
    const emoji = buildTable("🍎🍐🍞🥛🧀🍗🍚🥦🥕🧅🍋🍊🍇🫐🍓🥔🌽🍅🥬🥒", "emoji");
    const asciiCell = markdownRules.td?.(ascii.cell, [], ascii.parents, styles);
    const emojiCell = markdownRules.td?.(emoji.cell, [], emoji.parents, styles);

    expect(z.number().parse(cellDimensions(emojiCell).width)).toBeGreaterThan(
      z.number().parse(cellDimensions(asciiCell).width),
    );
  });
});

describe("NativeMarkdown rendering rules", () => {
  it("makes text selectable", async () => {
    const tree = await render(<NativeMarkdown>Copy this passage.</NativeMarkdown>);

    const selectionFlags = () =>
      tree.root
        .findAllByType(Text)
        .map((node) => node.props.selectable)
        .filter((value) => value !== undefined);

    expect(selectionFlags()).toEqual([true]);
  });

  it("renders fenced code in a labeled horizontal scroller with split styles", () => {
    const node = {
      ...astNode("fence", "fence", "const value = 1;\n"),
      sourceInfo: "typescript",
    };

    const result = markdownRules.fence?.(node, [], [], {
      codeLanguage: { fontSize: 12 },
      fence: { backgroundColor: "gray", fontFamily: "monospace", padding: 10 },
    });

    const fence = elementWithProps(
      result,
      z.object({ children: z.array(reactElement), style: z.unknown() }),
    );

    const [labelElement, scrollerElement] = fence.props.children;
    const label = elementWithProps(labelElement, z.object({ children: z.string() }));

    const scroller = elementWithProps(
      scrollerElement,
      z.object({
        children: reactElement,
        horizontal: z.boolean(),
        nestedScrollEnabled: z.boolean(),
      }),
    );

    const code = elementWithProps(
      scroller.props.children,
      z.object({ children: z.string(), selectable: z.boolean(), style: z.array(z.unknown()) }),
    );

    expect(fence.type).toBe("View");
    expect(fence.props.style).toEqual({ backgroundColor: "gray", padding: 10 });
    expect(label?.type).toBe("Text");
    expect(label?.props.children).toBe("typescript");
    expect(scroller?.type).toBe("ScrollView");
    expect(scroller?.props.horizontal).toBe(true);
    expect(scroller?.props.nestedScrollEnabled).toBe(true);
    expect(code.type).toBe("Text");
    expect(code.props.children).toBe("const value = 1;");
    expect(code.props.selectable).toBe(true);
    expect(code.props.style[1]).toEqual({ fontFamily: "monospace" });
  });
});

it("renders task list markers, preserving task-like prose", async () => {
  const tree = await render(
    <NativeMarkdown>{"[x] Not a task\n\n- [x] Done\n- [ ] Todo"}</NativeMarkdown>,
  );

  const text = tree.root.findAllByType(Text);
  const labels = text.map((node) => node.props.children);
  expect(labels).toContain("[x] Not a task");
  expect(labels).toContain("Done");
  expect(labels).toContain("Todo");
  expect(labels).not.toContain("[x] Done");
  expect(labels).not.toContain("[ ] Todo");
  expect(
    text.filter((node) => node.props.children === "☑ ").map((node) => node.props.selectable),
  ).toEqual([true]);
  expect(labels.filter((label) => label === "☐ ")).toHaveLength(1);
});

it("preserves ordered-list numbering across blocks and inside a bullet list", async () => {
  const tree = await render(
    <NativeMarkdown>
      {"1. First\n\n2. Second\n\n- Outer\n\n  7. Nested\n  8. Also nested"}
    </NativeMarkdown>,
  );

  const labels = tree.root.findAllByType(Text).map((node) => node.props.children);
  expect(labels).toContainEqual([1, "."]);
  expect(labels).toContainEqual([2, "."]);
  expect(labels).toContainEqual([7, "."]);
  expect(labels).toContainEqual([8, "."]);
});

it("numbers a loose ordered list written with repeated markers by position", async () => {
  const tree = await render(<NativeMarkdown>{"1. One\n\n1. Two\n\n1. Three"}</NativeMarkdown>);

  const labels = tree.root.findAllByType(Text).map((node) => node.props.children);
  expect(labels).toContainEqual([1, "."]);
  expect(labels).toContainEqual([2, "."]);
  expect(labels).toContainEqual([3, "."]);
});

it("repairs incomplete formatting on the live block until streaming ends", async () => {
  const markdown = "**previous\n\n**live";
  const tree = await render(<NativeMarkdown isStreaming>{markdown}</NativeMarkdown>);

  const labels = () => tree.root.findAllByType(Text).map((node) => node.props.children);
  expect(labels()).toContain("**previous");
  expect(labels()).toContain("live");
  expect(labels()).not.toContain("**live");

  await act(async () => {
    tree.update(<NativeMarkdown>{markdown}</NativeMarkdown>);
  });
  expect(labels()).toContain("**live");
});

function astNode(
  type: string,
  key: string,
  content: string,
  children: ASTNode[] = [],
  attributes: Record<string, string> = {},
): ASTNode {
  return {
    type,
    sourceType: type,
    key,
    content,
    markup: "",
    tokenIndex: 0,
    index: 0,
    attributes,
    children,
  };
}

const reactElement = z.custom<ReactElement>(isValidElement);

function elementWithProps<T extends z.ZodType>(value: ReactNode, schema: T) {
  if (!isValidElement(value)) throw new Error("Expected a rendered React element");

  return { type: value.type, props: schema.parse(value.props) };
}

function cellDimensions(value: ReactNode) {
  const element = elementWithProps(value, z.object({ style: z.array(z.unknown()) }));

  return z
    .object({
      minWidth: z.number().optional(),
      width: z.number().optional(),
      flexShrink: z.number().optional(),
      alignItems: z.string().optional(),
    })
    .parse(element.props.style[1]);
}

it("preserves an image loading in a markdown block when a paragraph is inserted before it", async () => {
  const markdown = "![Milk](https://images.example.test/milk.png)";
  const tree = await render(<NativeMarkdown>{markdown}</NativeMarkdown>);

  const image = tree.root.find(
    (node) => node.props.accessibilityLabel === "Milk" && node.props.onLoadStart,
  );

  expect(image.props.source).toEqual({ uri: "https://images.example.test/milk.png" });
  expect(image.props.onLayout).toBeTypeOf("function");
  await act(async () => {
    image.props.onLayout({ nativeEvent: { layout: { width: 240 } } });
    image.props.onLoadStart();
  });
  expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(1);
  await act(async () => {
    tree.update(<NativeMarkdown>{`Product matches\n\n${markdown}`}</NativeMarkdown>);
  });
  expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(1);
  await act(async () => {
    image.props.onLoad();
  });
  expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
});

const buildTable = (text: string, prefix: string) => {
  const cell = astNode("td", `${prefix}-cell`, text);
  const row = astNode("tr", `${prefix}-row`, "", [cell]);
  const body = astNode("tbody", `${prefix}-body`, "", [row]);
  const tableNode = astNode("table", `${prefix}-table`, "", [body]);

  return { cell, parents: [row, body, tableNode] };
};

async function pressLink(markdown: string) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<NativeMarkdown>{markdown}</NativeMarkdown>);
  });
  const link = tree.root.findAllByType(Text).find((node) => node.props.onPress);
  expect(link).toBeDefined();
  await act(async () => {
    link!.props.onPress();
  });
  await act(async () => {
    tree.unmount();
  });
}

// CommonMark reference definitions resolve across paragraphs and container blocks.
it.each([
  "[Docs][guide]\n\n[guide]: https://example.com/guide",
  "[Docs][]\n\n> [Docs]: https://example.com/guide",
  "[guide]\n\n- [guide]: https://example.com/guide",
])("resolves document-wide reference targets: %s", async (markdown) => {
  using openURL = vi.spyOn(Linking, "openURL");
  await pressLink(markdown);
  expect(openURL).toHaveBeenCalledExactlyOnceWith("https://example.com/guide");
});

it.each(["http://example.test/guide", "mailto:help@example.test"])(
  "opens supported links through the native URL handler: %s",
  async (url) => {
    using openURL = vi.spyOn(Linking, "openURL");
    await pressLink(`[Contact](${url})`);
    expect(openURL).toHaveBeenCalledExactlyOnceWith(url);
  },
);

it("keeps app deep links in agent replies out of the native URL handler", async () => {
  using openURL = vi.spyOn(Linking, "openURL");
  await pressLink("[Open](agents://auth/sso-callback)");
  expect(openURL).not.toHaveBeenCalled();
});

it.each([
  ["list", "- **Milk** and eggs\n- Bread", " rolls\n- Apples"],
  ["table", "| Item | Qty |\n| --- | --- |\n| Milk | 2 |", "\n| Eggs | 12 |"],
])("keeps the views already on screen as a streamed %s grows", async (_name, markdown, more) => {
  const tree = await render(<NativeMarkdown isStreaming>{markdown}</NativeMarkdown>);
  const texts = () => tree.root.findAllByType(Text);
  const before = texts();
  await act(async () => {
    tree.update(<NativeMarkdown isStreaming>{markdown + more}</NativeMarkdown>);
  });
  const after = new Set(texts());

  expect(after.size).toBeGreaterThan(before.length);
  // The test renderer returns the same instance only while its view stays mounted.
  expect(before.filter((text) => !after.has(text))).toHaveLength(0);
});

it("shows lettered options as written instead of as legal symbols", async () => {
  const tree = await render(
    <NativeMarkdown>{"(a) fly, (b) train, (c) car, (r) rideshare"}</NativeMarkdown>,
  );

  const labels = tree.root.findAllByType(Text).map((node) => node.props.children);
  expect(labels).toContain("(a) fly, (b) train, (c) car, (r) rideshare");
});
