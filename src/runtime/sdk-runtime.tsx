import {
  CopilotKitCoreRuntimeConnectionStatus as ConnectionStatus,
  useAgent,
  useCopilotKit,
  useFrontendTool,
  useRenderToolCall,
} from "@copilotkit/react-native/headless";
import type { ReactNode } from "react";
import type { AgentId } from "@/types";
import { ConversationProvider, type ProductTool } from "./app-runtime";
import { adaptConversation } from "./sdk-conversation";

export function SdkConversationProvider({
  agentId,
  children,
}: {
  agentId: AgentId;
  children: ReactNode;
}) {
  const selection = useAgent({ agentId });
  const { copilotkit } = useCopilotKit();
  const renderToolCall = useRenderToolCall();

  const conversation = adaptConversation(selection, copilotkit);

  const failed = !conversation && copilotkit.runtimeConnectionStatus === ConnectionStatus.Error;

  function reconnect() {
    const url = copilotkit.runtimeUrl;

    if (!url || copilotkit.runtimeConnectionStatus !== ConnectionStatus.Error) return;

    // connect() only starts the initial connection. Reset the failed endpoint without
    // remounting the account, which would discard drafts in every tab.
    copilotkit.setRuntimeUrl(undefined);
    copilotkit.setRuntimeUrl(url);
  }

  return (
    <ConversationProvider
      value={{ conversation, renderToolCall, retryConnection: failed ? reconnect : undefined }}
    >
      {children}
    </ConversationProvider>
  );
}

export function SdkProductTool({ tool }: { tool: ProductTool }) {
  useFrontendTool(tool, []);

  return null;
}
