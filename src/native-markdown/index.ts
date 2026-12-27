declare module "react-native-markdown-display" {
  export function removeTextStyleProps(
    style: import("react-native").TextStyle & import("react-native").ViewStyle,
  ): import("react-native").ViewStyle;
  export const textStyleProps: string[];

  interface ASTNode {
    /** markdown-it's fence info string. tokensToAST always copies it; test fixtures may omit it. */
    sourceInfo?: string;
  }

  /** <Markdown> also accepts its own parsed nodes as children, which skips its parse. */
  export function parser(
    source: string,
    transform: (nodes: ASTNode[]) => ASTNode[],
    markdownIt: MarkdownParser,
  ): import("react").ReactNode;
}

export { NativeMarkdown } from "./native-markdown";
