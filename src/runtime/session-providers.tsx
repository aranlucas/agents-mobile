import { useState } from "react";
import { Button, View, Text, ActivityIndicator } from "react-native";
import { useAuth } from "@/shared-auth";
import { CopilotKitProvider, useCopilotKit } from "@copilotkit/react-native/headless";
import type { ComponentProps, ReactNode } from "react";
import { ScreenSafeArea } from "@/components/screen-safe-area";
import { TopInsetHandled } from "@/components/top-inset";
import { AccountAgentProvider } from "@/components/app-providers";
import { createThreadStore } from "@/utils/thread-store";
import { AppRuntimeProvider } from "./app-runtime";
import { SdkConversationProvider, SdkProductTool } from "./sdk-runtime";
import type { LayoutBindings } from "./root-layout";

export function RuntimeProvider({ children }: { children: ReactNode }) {
  const { getToken, shoppingToken } = useAuth();
  const { copilotkit } = useCopilotKit();

  return (
    <AppRuntimeProvider
      value={{
        session: { getToken, shoppingToken },
        threads: createThreadStore({ runtimeUrl: copilotkit.runtimeUrl ?? "", getToken }),
        ConversationProvider: SdkConversationProvider,
        ProductTool: SdkProductTool,
      }}
    >
      {children}
    </AppRuntimeProvider>
  );
}

export function SessionAgentProvider({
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
      <ScreenSafeArea>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Button
            title={shoppingToken ? "Kroger authorized" : "Connect Kroger"}
            disabled={busy}
            onPress={() => perform(connectShopping)}
          />
          <Button title="Sign out" disabled={busy} onPress={() => perform(signOut)} />
        </View>
        {error ? <Text>{error}</Text> : null}
      </ScreenSafeArea>
      <TopInsetHandled value>
        <AccountAgentProvider userId={userId} Provider={CopilotKitProvider} {...props}>
          {children}
        </AccountAgentProvider>
      </TopInsetHandled>
    </>
  );
}
