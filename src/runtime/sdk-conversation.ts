import {
  CopilotKitCoreErrorCode as ErrorCode,
  type useAgent,
  type useCopilotKit,
} from "@copilotkit/react-native/headless";
import type { Conversation } from "./app-runtime";

type SdkClient = ReturnType<typeof useCopilotKit>["copilotkit"];

type SdkAgent = ReturnType<typeof useAgent>["agent"];

// Not every error ends the reply: a failed tool handler, for one, is reported back to the agent.
const FATAL = new Set<ErrorCode>([
  ErrorCode.AGENT_CONNECT_FAILED,
  ErrorCode.AGENT_RUN_FAILED,
  ErrorCode.AGENT_RUN_FAILED_EVENT,
  ErrorCode.AGENT_RUN_ERROR_EVENT,
  ErrorCode.AGENT_THREAD_LOCKED,
]);

/** The SDK resolves failed runs and connections normally and reports them only to subscribers. */
async function rejectOnFailure<T>(client: SdkClient, agent: SdkAgent, action: () => Promise<T>) {
  let failure: Error | undefined;

  const subscription = client.subscribe({
    onError: ({ error, code, context }) => {
      if (context.agentId === agent.agentId && FATAL.has(code)) failure ??= error;
    },
  });

  try {
    await action();
  } finally {
    subscription.unsubscribe();
  }

  if (failure) throw failure;
}

/** Load a stored thread's messages and state, following its reply if one is still running. */
export async function restoreThread(client: SdkClient, agent: SdkAgent) {
  const connect = () => rejectOnFailure(client, agent, () => client.connectAgent({ agent }));
  let replayFailed = false;

  try {
    await connect();
  } catch {
    replayFailed = true;
  }

  // While a reply is running the gateway replays only that run, without the user's message or
  // anything before it. Stored history always starts with a user message, so its absence means
  // the rest has to be loaded now that the run is over.
  const partial = agent.messages.length > 0 && !agent.messages.some(({ role }) => role === "user");

  if (replayFailed || partial) await connect();
}

/** Adapt each hook result. The SDK mutates the same agent across streamed updates. */
export function adaptConversation(
  agent: SdkAgent,
  client: SdkClient,
  /** agent.isRunning drops between a tool call and its follow-up run, so track the whole run. */
  [running, setRunning]: [boolean, (running: boolean) => void],
): Conversation {
  return {
    // The SDK pushes onto this array and extends streamed messages in place. Compiled components
    // compare by reference, so give them a new array for each update.
    messages: [...agent.messages],
    state: agent.state,
    isRunning: running || agent.isRunning,
    addMessage: (message) => {
      agent.addMessage(message);
    },
    run: async () => {
      setRunning(true);

      try {
        await rejectOnFailure(client, agent, () => client.runAgent({ agent }));
      } finally {
        setRunning(false);
      }
    },
    stop: () => client.stopAgent({ agent }),
    get headers() {
      return client.headers;
    },
    setHeaders: (headers) => {
      client.setHeaders(headers);
    },
  };
}
