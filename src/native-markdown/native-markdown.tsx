import { memo, useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Markdown, {
  MarkdownIt,
  type MarkdownProps,
  type RenderRules,
} from "react-native-markdown-display";
import remend from "remend";

import { splitMarkdownBlocks } from "./blocks";
import { markdownRules } from "./rules";
import { taskListPlugin } from "./task-list-plugin";

export type NativeMarkdownStyle = NonNullable<MarkdownProps["style"]>;

export type NativeMarkdownProps = {
  children: string;
  isStreaming?: boolean;
  onLinkPress?: (url: string) => boolean;
  style?: NativeMarkdownStyle;
};

const markdownIt = new MarkdownIt({ typographer: true }).use(taskListPlugin);

type MarkdownBlockProps = {
  children: string;
  markdownRules: RenderRules;
  onLinkPress: (url: string) => boolean;
  style: NativeMarkdownStyle;
};

const MarkdownBlock = memo(function MarkdownBlock({
  children,
  markdownRules: rules,
  onLinkPress,
  style,
}: MarkdownBlockProps) {
  return (
    <Markdown markdownit={markdownIt} onLinkPress={onLinkPress} rules={rules} style={style}>
      {children}
    </Markdown>
  );
});

export const NativeMarkdown = memo(function NativeMarkdown({
  children,
  isStreaming = false,
  onLinkPress = safeLink,
  style,
}: NativeMarkdownProps) {
  const mergedStyle = useMemo(() => mergeStyles(style), [style]);

  const blocks = useMemo(
    () => prepareMarkdownBlocks(children, isStreaming),
    [children, isStreaming],
  );

  if (blocks.length === 0) return null;

  return (
    <View>
      {blocks.map((block) => (
        <MarkdownBlock
          key={block.key}
          markdownRules={markdownRules}
          onLinkPress={onLinkPress}
          style={mergedStyle}
        >
          {block.content}
        </MarkdownBlock>
      ))}
    </View>
  );
});

function prepareMarkdownBlocks(markdown: string, isStreaming = false) {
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

const baseStyle: NativeMarkdownStyle = {
  body: { color: "#111111", flexShrink: 1, fontSize: 15, lineHeight: 22 },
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
    backgroundColor: "#e8e8e8",
    borderColor: "#d8d8d8",
    fontFamily: monospaceFont,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  code_block: {
    backgroundColor: "#e8e8e8",
    borderColor: "#d8d8d8",
    borderRadius: 8,
    fontFamily: monospaceFont,
    overflow: "hidden",
    padding: 10,
  },
  fence: {
    backgroundColor: "#e8e8e8",
    borderColor: "#d8d8d8",
    borderRadius: 8,
    fontFamily: monospaceFont,
    overflow: "hidden",
    padding: 10,
  },
  codeLanguage: {
    color: "#666666",
    fontFamily: monospaceFont,
    fontSize: 12,
    marginBottom: 6,
  },
  link: { color: "#1268b3" },
  tableScroller: { maxWidth: "100%", marginBottom: 8 },
  table: { borderColor: "#d8d8d8", borderRadius: 8, overflow: "hidden" },
  thead: { backgroundColor: "#e8e8e8" },
  tr: { borderColor: "#d8d8d8" },
  th: { fontWeight: "600", paddingHorizontal: 8, paddingVertical: 4 },
  td: { paddingHorizontal: 8, paddingVertical: 4 },
};

function mergeStyles(style?: NativeMarkdownStyle): NativeMarkdownStyle {
  if (!style) return baseStyle;

  const merged: NativeMarkdownStyle = { ...baseStyle };

  for (const [key, value] of Object.entries(style)) {
    merged[key] = StyleSheet.flatten([baseStyle[key], value]);
  }

  return merged;
}

function safeLink(url: string): boolean {
  return /^(?:https?:|mailto:)/iu.test(url);
}
