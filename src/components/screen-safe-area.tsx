import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export type ScreenSafeAreaProps = {
  children: ReactNode;
  style: StyleProp<ViewStyle>;
};

export function ScreenSafeArea({ children, style }: ScreenSafeAreaProps) {
  return (
    <SafeAreaView style={style} edges={["top"]}>
      {children}
    </SafeAreaView>
  );
}
