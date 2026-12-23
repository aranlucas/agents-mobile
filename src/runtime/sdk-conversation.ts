import type { useAgent, useCopilotKit } from "@copilotkit/react-native/headless";
import type { Conversation } from "./app-runtime";

type SdkClient = ReturnType<typeof useCopilotKit>["copilotkit"];

/** Adapt each hook result. The SDK mutates the same agent across streamed updates. */
export function adaptConversation(
  { agent, isReady }: ReturnType<typeof useAgent>,
  client: SdkClient,
): Conversation | undefined {
  // A provisional agent repeats /info on send and loses its messages when discovery finishes.
  if (!isReady || !agent) return undefined;

  return {
    messages: agent.messages,
    state: agent.state,
    isRunning: agent.isRunning,
    addMessage: (message) => {
      agent.addMessage(message);
    },
    run: async () => {
      await client.runAgent({ agent });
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
