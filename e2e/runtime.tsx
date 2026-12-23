// Fixture adapter for existing application ports; production never imports it.
import { useRef, useState, type ReactNode } from "react";
import { Tabs, Redirect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { agentIcons } from "../src/runtime/agent-icons";
import {
  AppRuntimeProvider,
  ConversationProvider,
  type Conversation,
} from "../src/runtime/app-runtime";
import type { LayoutBindings } from "../src/runtime/root-layout";
import type { AgentId } from "../src/types";

function Host({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function FixtureConversation({ children, agentId }: { children: ReactNode; agentId: AgentId }) {
  const [messages, setMessages] = useState<Conversation["messages"]>([]);
  const [state, setState] = useState({});
  const [isRunning, setRunning] = useState(false);
  const finish = useRef<() => void>(() => {});
  const lastMessage = useRef("");

  const conversation: Conversation = {
    messages,
    state,
    isRunning,
    headers: {},
    setHeaders: () => {},
    addMessage(message) {
      lastMessage.current = message.content;
      setMessages((current) => [...current, message]);
    },
    stop() {
      finish.current();
    },
    async run() {
      const content = lastMessage.current;

      if (content === "Stream a reply") {
        setRunning(true);
        setMessages((current) => [
          ...current,
          { id: `partial-${current.length}`, role: "assistant", content: "Partial reply" },
        ]);
        await new Promise<void>((resolve) => {
          finish.current = resolve;
        });
        setRunning(false);

        return;
      }

      setState(agentId === "travel" ? { destination: "Kyoto", status: "drafting" } : {});
      setMessages((current) => [
        ...current,
        {
          id: `reply-${current.length}`,
          role: "assistant",
          content: `Received: ${content}`,
        },
      ]);
    },
  };

  return (
    <ConversationProvider value={{ conversation, renderToolCall: () => null }}>
      {children}
    </ConversationProvider>
  );
}

function RuntimeProvider({ children }: { children: ReactNode }) {
  const attempts = useRef(0);

  return (
    <AppRuntimeProvider
      value={{
        session: {
          userId: "ci-fixture",
          getToken: async () => {
            attempts.current += 1;

            if (attempts.current === 1) throw new Error("Controlled offline token refresh");

            return "fixture-token";
          },
        },
        ConversationProvider: FixtureConversation,
        ProductTool: () => null,
      }}
    >
      {children}
    </AppRuntimeProvider>
  );
}

export const productionBindings: LayoutBindings = {
  providers: {
    AuthProvider: Host,
    AgentProvider: Host,
    RuntimeProvider,
    clientId: "",
    runtimeUrl: "",
  },
  navigation: {
    Tabs,
    Redirect,
    icons: agentIcons,
  },
  StatusBar,
  wrap: (component) => component,
};
