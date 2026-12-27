import { useContext } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TopInsetHandled, type ScreenSafeAreaProps } from "./top-inset";

export function ScreenSafeArea({ children, style }: ScreenSafeAreaProps) {
  const handled = useContext(TopInsetHandled);

  return (
    <SafeAreaView style={style} edges={handled ? [] : ["top"]}>
      {children}
    </SafeAreaView>
  );
}
