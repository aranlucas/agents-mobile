import { memo, useMemo } from "react";
import { Platform, View } from "react-native";
import Markdown, {
  MarkdownIt,
  parser,
  type ASTNode,
  type MarkdownProps,
} from "react-native-markdown-display";
import remend from "remend";

import { splitMarkdownBlocks } from "./blocks";
import { markdownRules } from "./rules";
import { taskListPlugin } from "./task-list-plugin";

type NativeMarkdownStyle = NonNullable<MarkdownProps["style"]>;

type NativeMarkdownProps = {
  children: string;
  isStreaming?: boolean;
};

// Keep smart quotes, but not the replacements that turn "option (c)" into "option ©".
const markdownIt = new MarkdownIt({ typographer: true })
  .use(taskListPlugin)
  .disable("replacements");

const MarkdownBlock = memo(function MarkdownBlock({ children }: { children: string }) {
  return (
    <Markdown
      markdownit={markdownIt}
      onLinkPress={safeLink}
      rules={markdownRules}
      style={baseStyle}
    >
      {parser(children, (nodes) => assignStableKeys(nodes, ""), markdownIt)}
    </Markdown>
  );
});

/**
 * The library gives every node a new unique key on each parse, so each streamed token would unmount
 * and rebuild every native view in the growing block. Keys based on position let React update it.
 */
function assignStableKeys(nodes: ASTNode[], parentKey: string): ASTNode[] {
  for (const [index, node] of nodes.entries()) {
    // An image keeps the size it measured on mount, so a different source needs a new view.
    const source = node.type === "image" ? `:${node.attributes.src}` : "";
    node.key = `${parentKey}/${index}:${node.type}${source}`;
    assignStableKeys(node.children, node.key);
  }

  return nodes;
}

export const NativeMarkdown = memo(function NativeMarkdown({
  children,
  isStreaming = false,
}: NativeMarkdownProps) {
  const blocks = useMemo(
    () => prepareMarkdownBlocks(children, isStreaming),
    [children, isStreaming],
  );

  if (blocks.length === 0) return null;

  return (
    <View>
      {blocks.map((block) => (
        <MarkdownBlock key={block.key}>{block.content}</MarkdownBlock>
      ))}
    </View>
  );
});

function prepareMarkdownBlocks(markdown: string, isStreaming: boolean) {
  // Reference definitions belong to the entire document, including definitions
  // nested in lists/quotes. Keep their parser context together. False positives
  // (e.g. code containing ]:) only opt out of block memoization.
  const blocks = markdown.includes("]:") ? [markdown] : splitMarkdownBlocks(markdown);

  const occurrences = new Map<string, number>();

  return blocks.map((content, index) => {
    if (isStreaming && index === blocks.length - 1) {
      // Keep the growing block mounted as each token arrives.
      return { key: `streaming-${index}`, content: remend(content) };
    }

    const occurrence = occurrences.get(content) ?? 0;
    occurrences.set(content, occurrence + 1);

    return { key: `${occurrence}:${content}`, content };
  });
}

const monospaceFont = Platform.select({ ios: "Menlo", default: "monospace" });

const codeBlockStyle: NativeMarkdownStyle[string] = {
  backgroundColor: "#e4e4e4",
  borderColor: "#d8d8d8",
  borderRadius: 8,
  fontFamily: monospaceFont,
  overflow: "hidden",
  padding: 10,
};

const baseStyle: NativeMarkdownStyle = {
  textgroup: { maxWidth: "100%" },
  body: { color: "#111111", flexShrink: 1, fontSize: 14, lineHeight: 20 },
  paragraph: { marginTop: 0, marginBottom: 8 },
  heading1: { fontSize: 24, lineHeight: 30, marginTop: 4, marginBottom: 8 },
  heading2: { fontSize: 21, lineHeight: 27, marginTop: 4, marginBottom: 8 },
  heading3: { fontSize: 18, lineHeight: 24, marginTop: 2, marginBottom: 6 },
  heading4: { fontSize: 16, lineHeight: 22, marginTop: 2, marginBottom: 6 },
  heading5: { fontSize: 15, lineHeight: 21, marginTop: 2, marginBottom: 6 },
  heading6: { fontSize: 14, lineHeight: 20, marginTop: 2, marginBottom: 6 },
  bullet_list: { marginBottom: 8 },
  ordered_list: { marginBottom: 8 },
  blockquote: { borderColor: "#d8d8d8", marginLeft: 0, paddingHorizontal: 10 },
  checkbox: { color: "#666666" },
  code_inline: {
    backgroundColor: "#e4e4e4",
    borderColor: "#d8d8d8",
    fontFamily: monospaceFont,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  code_block: codeBlockStyle,
  fence: codeBlockStyle,
  codeLanguage: {
    color: "#666666",
    fontFamily: monospaceFont,
    fontSize: 12,
    marginBottom: 6,
  },
  link: { color: "#1268b3" },
  tableScroller: { maxWidth: "100%", marginBottom: 8 },
  table: { borderColor: "#d8d8d8", borderRadius: 8, overflow: "hidden" },
  thead: { backgroundColor: "#e4e4e4" },
  tr: { borderColor: "#d8d8d8" },
  th: { fontWeight: "600", paddingHorizontal: 8, paddingVertical: 4 },
  td: { paddingHorizontal: 8, paddingVertical: 4 },
};

function safeLink(url: string): boolean {
  return /^(?:https?:|mailto:)/iu.test(url);
}
