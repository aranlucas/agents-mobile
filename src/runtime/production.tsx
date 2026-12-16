import { useState } from "react";
import { Button, View, Text, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/shared-auth";
import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import { Redirect, Tabs } from "expo-router";
import { Dumbbell, HeartPulse, Plane, ShoppingCart } from "lucide-react-native";
import type { ComponentProps, ReactNode } from "react";
import { getCopilotKitRuntimeUrl } from "@/utils/agent-config";
import { Sentry } from "@/utils/sentry";
import { AccountAgentProvider } from "@/components/app-providers";
import { AppRuntimeProvider } from "./app-runtime";
import { SdkConversationProvider, SdkProductTool } from "./sdk-runtime";
import type { LayoutBindings } from "./root-layout";

function RuntimeProvider({ children }: { children: ReactNode }) {
  const { userId, getToken, shoppingToken } = useAuth();

  return (
    <AppRuntimeProvider
      value={{
        session: { userId, getToken, shoppingToken },
        ConversationProvider: SdkConversationProvider,
        ProductTool: SdkProductTool,
      }}
    >
      {children}
    </AppRuntimeProvider>
  );
}

function SessionAgentProvider({
  children,
  ...props
}: ComponentProps<LayoutBindings["providers"]["AgentProvider"]>) {
  const { userId, isLoaded, signIn, signOut, shoppingToken, connectShopping } = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    void action()
      .catch(() => setError("Authorization failed. Please try again."))
      .finally(() => setBusy(false));
  }

  if (!isLoaded) return <ActivityIndicator />;

  if (!userId)
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24 }}>
        <Text>Agents</Text>
        <Text>Use your shared account to continue.</Text>
        <Button title="Sign in" disabled={busy} onPress={() => perform(signIn)} />
        <Text>{error}</Text>
      </View>
    );

  return (
    <>
      <SafeAreaView edges={["top"]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Button
            title={shoppingToken ? "Kroger authorized" : "Connect Kroger"}
            disabled={busy}
            onPress={() => perform(connectShopping)}
          />
          <Button title="Sign out" disabled={busy} onPress={() => perform(signOut)} />
        </View>
        {error ? <Text>{error}</Text> : null}
      </SafeAreaView>
      <AccountAgentProvider userId={userId} Provider={CopilotKitProvider} {...props}>
        {children}
      </AccountAgentProvider>
    </>
  );
}

export const productionBindings: LayoutBindings = {
  providers: {
    AuthProvider,
    AgentProvider: SessionAgentProvider,
    RuntimeProvider,
    clientId:
      Constants.expoConfig?.extra?.authClientId ?? process.env.EXPO_PUBLIC_AUTH_CLIENT_ID ?? "",
    runtimeUrl: getCopilotKitRuntimeUrl(),
  },
  navigation: {
    Tabs,
    Redirect,
    icons: { travel: Plane, grocery: ShoppingCart, fitness: Dumbbell, wellness: HeartPulse },
  },
  StatusBar,
  wrap: Sentry.wrap,
};
