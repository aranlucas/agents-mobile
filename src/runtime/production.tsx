import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import { Redirect, Tabs } from "expo-router";
import { getCopilotKitRuntimeUrl } from "@/utils/agent-config";
import { Sentry } from "@/utils/sentry";
import { agentIcons } from "./agent-icons";
import type { LayoutBindings } from "./root-layout";
import { AuthRequest, CodeChallengeMethod } from "expo-auth-session";
import { AuthProvider } from "@/shared-auth";
import { RuntimeProvider, SessionAgentProvider } from "./session-providers";

export const productionBindings: LayoutBindings = {
  providers: {
    AuthProvider: (props) => (
      <AuthProvider
        {...props}
        scheme={Constants.expoConfig?.scheme}
        start={(config) =>
          new AuthRequest({ ...config, codeChallengeMethod: CodeChallengeMethod.S256 })
        }
      />
    ),
    AgentProvider: SessionAgentProvider,
    RuntimeProvider,
    clientId:
      Constants.expoConfig?.extra?.authClientId ?? process.env.EXPO_PUBLIC_AUTH_CLIENT_ID ?? "",
    runtimeUrl: getCopilotKitRuntimeUrl(),
  },
  navigation: {
    Tabs,
    Redirect,
    icons: agentIcons,
  },
  StatusBar,
  wrap: Sentry.wrap,
};
