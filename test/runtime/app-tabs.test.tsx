import { AppTabs } from "@/components/app-tabs";
import { NavigationProvider, type Navigation } from "@/runtime/navigation";
import * as native from "react-native";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";

const Icon = () => null;

it.each(["light", "dark"] as const)(
  "keeps tabs readable on the white chat surface in %s mode",
  async (scheme) => {
    using _preference = vi.spyOn(native, "useColorScheme").mockReturnValue(scheme);

    const Tabs = Object.assign(
      vi.fn((_props: React.ComponentProps<Navigation["Tabs"]>) => null),
      { Screen: () => null },
    );

    const navigation = {
      Tabs,
      Redirect: () => null,
      icons: { travel: Icon, grocery: Icon, fitness: Icon, wellness: Icon },
    };

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <NavigationProvider value={navigation}>
          <AppTabs />
        </NavigationProvider>,
      );
    });
    await act(async () => tree.unmount());
    expect(Tabs.mock.calls[0]?.[0].screenOptions).toMatchObject({
      tabBarStyle: { backgroundColor: "#fff" },
      tabBarActiveTintColor: "#000",
    });
  },
);
