import {
  CopilotKitCoreRuntimeConnectionStatus as ConnectionStatus,
  useAgent,
  useCopilotKit,
  useFrontendTool,
  useRenderToolCall,
} from "@copilotkit/react-native/headless";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type ComponentProps,
} from "react";
import { runWithCurrentToken } from "@/utils/copilotkit-auth";
import {
  ConversationProvider,
  useAppRuntime,
  type AppRuntime,
  type ConversationValue,
  type ProductTool,
} from "./app-runtime";
import { adaptConversation, restoreThread } from "./sdk-conversation";

const LocalAgentId = createContext<string | undefined>(undefined);

export function SdkConversationProvider({
  agentId,
  threadId,
  restore,
  children,
}: ComponentProps<AppRuntime["ConversationProvider"]>) {
  const { copilotkit } = useCopilotKit();
  const available = agentId in copilotkit.agents;
  const [discovered, setDiscovered] = useState(available);

  if (available && !discovered) setDiscovered(true);
  // A private agent per thread: a reply can only ever reach the thread that asked for it.
  // One registered before discovery would ask for /info again on first use, so replace it once.
  const localId = `${agentId}:${threadId}${discovered ? "" : ":connecting"}`;
  const { agent, isReady } = useAgent({ agentId: localId, runtimeAgentId: agentId, threadId });
  const renderToolCall = useRenderToolCall();
  const { userId, getToken } = useAppRuntime().session;
  const running = useState(false);

  const [restoring, setRestoring] = useState<ConversationValue["restoring"]>(
    restore ? "pending" : undefined,
  );

  const status = copilotkit.runtimeConnectionStatus;
  const ready = isReady && available && agent.agentId === localId;

  const failed =
    !ready &&
    (status === ConnectionStatus.Error || (isReady && status === ConnectionStatus.Connected));

  const load = useEffectEvent(() =>
    runWithCurrentToken({
      copilotkit,
      getToken,
      userId,
      // Headers are shared by every tab, so keep the token another tab's run may be using.
      shoppingToken: copilotkit.headers["X-Kroger-Access-Token"],
      run: () => restoreThread(copilotkit, agent),
    }),
  );

  useEffect(() => {
    if (restoring !== "pending" || !ready) return undefined;
    let current = true;
    load().then(
      () => {
        if (current) setRestoring(undefined);
      },
      () => {
        if (current) setRestoring("failed");
      },
    );

    return () => {
      current = false;
    };
  }, [restoring, ready]);

  function reconnect() {
    const url = copilotkit.runtimeUrl;

    if (!url) return;

    // connect() only starts the initial connection. Reset the failed endpoint without
    // remounting the account, which would discard drafts in every tab.
    copilotkit.setRuntimeUrl(undefined);
    copilotkit.setRuntimeUrl(url);
  }

  return (
    <LocalAgentId value={localId}>
      <ConversationProvider
        value={{
          conversation: ready ? adaptConversation(agent, copilotkit, running) : undefined,
          renderToolCall,
          retryConnection: failed ? reconnect : undefined,
          restoring,
          retryRestore: () => setRestoring("pending"),
        }}
      >
        {children}
      </ConversationProvider>
    </LocalAgentId>
  );
}

/** Offered to the enclosing conversation only. The SDK matches tools to its private agent id. */
export function SdkProductTool({ tool }: { tool: ProductTool }) {
  const agentId = useContext(LocalAgentId);
  useFrontendTool({ ...tool, agentId }, [agentId]);

  return null;
}
