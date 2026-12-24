declare module "react-native-markdown-display" {
  export function removeTextStyleProps(
    style: import("react-native").TextStyle & import("react-native").ViewStyle,
  ): import("react-native").ViewStyle;
  export const textStyleProps: string[];
  /** <Markdown> also accepts its own parsed nodes as children, which skips its parse. */
  export function parser(
    source: string,
    transform: (nodes: ASTNode[]) => ASTNode[],
    markdownIt: MarkdownParser,
  ): import("react").ReactNode;
}

export { NativeMarkdown } from "./native-markdown";

export type { NativeMarkdownStyle } from "./native-markdown";
