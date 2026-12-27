import { createContext, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

// A header clears the status bar for its children. A modal owns a separate window.
export const TopInsetHandled = createContext(false);

export type ScreenSafeAreaProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};
