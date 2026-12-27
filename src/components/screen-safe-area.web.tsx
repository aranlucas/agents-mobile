import { View } from "react-native";
import { useContext } from "react";
import { TopInsetHandled, type ScreenSafeAreaProps } from "./top-inset";

// Router 58 disables safe-area measurements on web. CSS keeps the inset
// correct during server rendering and hydration, without another provider.
export function ScreenSafeArea({ children, style }: ScreenSafeAreaProps) {
  const handled = useContext(TopInsetHandled);

  return (
    <View style={style}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
          paddingTop: handled ? 0 : "env(safe-area-inset-top, 0px)",
        }}
      >
        {children}
      </div>
    </View>
  );
}
