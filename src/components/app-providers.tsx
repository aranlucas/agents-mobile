import type { TokenCache } from "@/session-client";
import type { ComponentType, ReactNode } from "react";

export type ProviderBindings = {
  AuthProvider: ComponentType<{
    children: ReactNode;
    runtimeUrl: string;
    clientId: string;
    tokenCache?: TokenCache;
  }>;
  AgentProvider: ComponentType<{
    children: ReactNode;
    runtimeUrl: string;
    defaultThrottleMs: number;
    useSingleEndpoint: boolean;
  }>;
  RuntimeProvider: ComponentType<{ children: ReactNode }>;
  clientId: string;
  runtimeUrl: string;
};

export function AppProviders({
  children,
  tokenCache,
  bindings,
}: {
  children: ReactNode;
  tokenCache?: TokenCache;
  bindings: ProviderBindings;
}) {
  const { AuthProvider, AgentProvider, RuntimeProvider, clientId, runtimeUrl } = bindings;

  return (
    <AuthProvider runtimeUrl={runtimeUrl} clientId={clientId} tokenCache={tokenCache}>
      {/* Coalesce message and state updates during bursts. Run lifecycle events stay immediate. */}
      <AgentProvider defaultThrottleMs={50} runtimeUrl={runtimeUrl} useSingleEndpoint={false}>
        <RuntimeProvider>{children}</RuntimeProvider>
      </AgentProvider>
    </AuthProvider>
  );
}

/** Remount the SDK client and local drafts together when the account changes. */
export function AccountAgentProvider({
  userId,
  Provider,
  ...props
}: React.ComponentProps<ProviderBindings["AgentProvider"]> & {
  userId: string | null | undefined;
  Provider: ProviderBindings["AgentProvider"];
}) {
  return <Provider key={userId ?? "anonymous"} {...props} />;
}
