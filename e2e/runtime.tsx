// Fixture adapter for existing application ports; production never imports it.
import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Tabs, Redirect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { agentIcons } from "../src/runtime/agent-icons";
import {
  AppRuntimeProvider,
  ConversationProvider,
  type AppRuntime,
  type Conversation,
} from "../src/runtime/app-runtime";
import type { LayoutBindings } from "../src/runtime/root-layout";
import type { AgentId } from "../src/types";
import type { Thread, ThreadStore } from "../src/utils/thread-store";

function Host({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

type StoredMessage = { id: string; role: "user" | "assistant"; content: string };

type StoredThread = Thread & { messages: StoredMessage[]; state: Conversation["state"] };

const DAY = 86_400_000;

/** Stands in for the gateway's stored threads: two earlier travel chats, one of them unnamed. */
const stored: Record<AgentId, StoredThread[]> = {
  travel: [
    {
      id: "packing",
      name: null,
      updatedAt: new Date(Date.now() - 12 * DAY).toISOString(),
      messages: [
        { id: "packing-1", role: "user", content: "What should I pack?" },
        { id: "packing-2", role: "assistant", content: "Layers and good shoes." },
      ],
      state: {},
    },
    {
      id: "lisbon",
      name: "Plan Lisbon",
      updatedAt: new Date(Date.now() - DAY).toISOString(),
      messages: [
        { id: "lisbon-1", role: "user", content: "Plan Lisbon" },
        { id: "lisbon-2", role: "assistant", content: "Start in Alfama." },
      ],
      state: { destination: "Lisbon", status: "drafting" },
    },
  ],
  grocery: [],
  fitness: [],
  wellness: [],
};

let deletions = 0;

const threads: ThreadStore = {
  list: async (agentId) => [...stored[agentId]],
  async remove(agentId, threadId) {
    deletions += 1;

    if (deletions === 1) throw new Error("Controlled failed deletion");

    stored[agentId] = stored[agentId].filter(({ id }) => id !== threadId);
  },
};

function FixtureConversation({
  children,
  agentId,
  threadId,
  restore,
}: ComponentProps<AppRuntime["ConversationProvider"]>) {
  const [thread, setThread] = useState<StoredThread>(() => {
    const existing = restore ? stored[agentId].find(({ id }) => id === threadId) : undefined;

    return existing ?? { id: threadId, updatedAt: "", messages: [], state: {} };
  });

  const [isRunning, setRunning] = useState(false);
  const latest = useRef(thread);
  const finish = useRef<() => void>(() => {});

  function save(message: StoredMessage, state = latest.current.state) {
    const { name, messages } = latest.current;

    latest.current = {
      id: threadId,
      name: name ?? message.content,
      updatedAt: new Date().toISOString(),
      messages: [...messages, message],
      state,
    };

    stored[agentId] = [...stored[agentId].filter(({ id }) => id !== threadId), latest.current];
    setThread(latest.current);
  }

  const conversation: Conversation = {
    messages: thread.messages,
    state: thread.state,
    isRunning,
    headers: {},
    setHeaders: () => {},
    addMessage: (message) => save(message),
    stop() {
      finish.current();
    },
    async run() {
      const { messages } = latest.current;
      const content = messages.at(-1)?.content;

      if (content === "Stream a reply") {
        setRunning(true);
        save({ id: `partial-${messages.length}`, role: "assistant", content: "Partial reply" });
        await new Promise<void>((resolve) => {
          finish.current = resolve;
        });
        setRunning(false);

        return;
      }

      save(
        { id: `reply-${messages.length}`, role: "assistant", content: `Received: ${content}` },
        agentId === "travel" ? { destination: "Kyoto", status: "drafting" } : {},
      );
    },
  };

  return (
    <ConversationProvider
      value={{ conversation, renderToolCall: () => null, retryRestore: () => {} }}
    >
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
        threads,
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
