import { createContext, useContext, useState, type ReactNode, type ComponentType } from "react";
import type { ToolCall, useFrontendTool, useAgent } from "@copilotkit/react-native/headless";
import type { ProductResults } from "@/types/product-results";
import type { AgentId } from "@/types";
import type { ThreadStore } from "@/utils/thread-store";

export type Session = {
  shoppingToken?: string;
  userId: string | null | undefined;
  getToken: () => Promise<string | null>;
};

export type Conversation = {
  messages: NonNullable<ReturnType<typeof useAgent>["agent"]>["messages"];
  state: unknown;
  /** True until the whole reply settles, including follow-up runs after a tool call. */
  isRunning: boolean;
  addMessage(message: { id: string; role: "user"; content: string }): void;
  run(): Promise<void>;
  stop(): void;
  readonly headers: Record<string, string>;
  setHeaders(headers: Record<string, string | null | undefined>): void;
};

export type ProductTool = Parameters<typeof useFrontendTool<ProductResults>>[0];

/** Application ports. SDK hooks stay in the production adapter, native I/O at the root. */
export type AppRuntime = {
  session: Session;
  threads: ThreadStore;
  /** Owns one thread for as long as it is mounted. Threads never share messages or state. */
  ConversationProvider: ComponentType<{
    agentId: AgentId;
    threadId: string;
    /** Load the thread's stored messages and state on mount. */
    restore: boolean;
    children: ReactNode;
  }>;
  ProductTool: ComponentType<{ tool: ProductTool }>;
};

const RuntimeContext = createContext<AppRuntime | null>(null);

type Drafts = Partial<Record<AgentId, string>>;

const DraftContext = createContext<[Drafts, React.Dispatch<React.SetStateAction<Drafts>>] | null>(
  null,
);

export function useAgentDrafts() {
  const drafts = useContext(DraftContext);

  if (!drafts) throw new Error("AppRuntimeProvider is required");

  return drafts;
}

export function AppRuntimeProvider({
  value,
  children,
}: {
  value: AppRuntime;
  children: ReactNode;
}) {
  // The runtime survives tab remounts and is recreated when the account changes.
  const drafts = useState<Drafts>({});

  return (
    <RuntimeContext value={value}>
      <DraftContext value={drafts}>{children}</DraftContext>
    </RuntimeContext>
  );
}

export function useAppRuntime(): AppRuntime {
  const runtime = useContext(RuntimeContext);

  if (!runtime) throw new Error("AppRuntimeProvider is required");

  return runtime;
}

export type ConversationValue = {
  conversation: Conversation | undefined;
  retryConnection?: () => void;
  /** Loading a stored conversation. Undefined once it is ready, or for a new chat. */
  restoring?: "pending" | "failed";
  retryRestore: () => void;
  renderToolCall: (input: { toolCall: ToolCall }) => ReactNode;
};

const ConversationContext = createContext<ConversationValue | null>(null);

export function ConversationProvider({
  value,
  children,
}: {
  value: ConversationValue;
  children: ReactNode;
}) {
  return <ConversationContext value={value}>{children}</ConversationContext>;
}

export function useConversation() {
  const value = useContext(ConversationContext);

  if (!value) throw new Error("ConversationProvider is required");

  return value;
}
