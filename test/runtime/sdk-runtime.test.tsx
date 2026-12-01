import { useEffect } from "react";
import { CopilotKitProvider, useCopilotKit } from "@copilotkit/react-native/headless";
import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import GroceryScreen from "@/app/grocery";
import { AppProviders } from "@/components/app-providers";
import { AppRuntimeProvider, type AppRuntime } from "@/runtime/app-runtime";
import { SdkConversationProvider, SdkProductTool } from "@/runtime/sdk-runtime";

const toolCall = {
  id: "products",
  type: "function" as const,
  function: {
    name: "show_product_results",
    arguments: JSON.stringify({ products: [{ upc: "123", name: "Organic Whole Milk", price: 5 }] }),
  },
};

function AuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("uses the installed SDK for discovery, live conversation updates, authenticated dispatch, and product rendering", async () => {
  // React Native exposes window; the SDK deliberately skips runtime discovery in SSR.
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  const requests = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (new Request(input).url !== "https://runtime.example.test/info")
      throw new Error(`Unexpected SDK request: ${new Request(input).url}`);

    return Response.json({ agents: { grocery: { description: "Grocery" } } });
  });

  let client: ReturnType<typeof useCopilotKit>["copilotkit"] | undefined;

  function CaptureClient() {
    const current = useCopilotKit().copilotkit;
    useEffect(() => {
      client = current;
    }, [current]);

    return null;
  }

  const runtime: AppRuntime = {
    session: { userId: "fixture-user", getToken: async () => "fixture-token" },
    ConversationProvider: SdkConversationProvider,
    ProductTool: SdkProductTool,
  };

  function RuntimeProvider({ children }: { children: ReactNode }) {
    return <AppRuntimeProvider value={runtime}>{children}</AppRuntimeProvider>;
  }

  let tree: ReactTestRenderer | undefined;
  await act(async () => {
    tree = create(
      <AppProviders
        bindings={{
          AuthProvider,
          AgentProvider: CopilotKitProvider,
          RuntimeProvider,
          publishableKey: "fixture-key",
          runtimeUrl: "https://runtime.example.test",
        }}
      >
        <CaptureClient />
        <GroceryScreen />
      </AppProviders>,
    );
  });
  await act(async () => {
    await vi.waitFor(() => expect(client?.getAgent("grocery")).toBeDefined());
  });
  expect(requests).toHaveBeenCalled();

  if (!client || !tree) throw new Error("SDK provider did not mount");
  expect(client.getTool({ toolName: "show_product_results", agentId: "grocery" })).toMatchObject({
    agentId: "grocery",
    handler: expect.any(Function),
  });
  const agent = client.getAgent("grocery");

  if (!agent) throw new Error("SDK discovery did not provide the grocery agent");

  const reply = {
    id: "assistant",
    role: "assistant" as const,
    content: "Here are your results.",
    toolCalls: [toolCall],
  };

  await act(async () => {
    agent.setState({ status: "ready", meal_plan: "Dinner" });
    agent.setMessages([reply]);
  });

  const labels = () => tree.root.findAllByType("Text").map((node) => node.props.children);

  expect(labels()).toContain("Dinner");
  expect(labels()).toContain("ready");
  expect(labels()).toContain("Here are your results.");
  expect(labels()).toContain("Organic Whole Milk");

  let dispatchedHeaders: typeof client.headers | undefined;

  const dispatch = vi.spyOn(client, "runAgent").mockImplementation(async () => {
    dispatchedHeaders = { ...client.headers };
  });

  const input = tree.root.findByType("TextInput");
  await act(async () => {
    input.props.onChangeText("  Find milk  ");
  });
  await act(async () => {
    await input.props.onSubmitEditing();
  });

  expect(dispatchedHeaders).toMatchObject({
    Authorization: "Bearer fixture-token",
    "x-clerk-user-id": "fixture-user",
  });
  expect(agent.messages.at(-1)).toMatchObject({ role: "user", content: "Find milk" });
  expect(dispatch).toHaveBeenCalledExactlyOnceWith({ agent });
  expect(input.props.value).toBe("");
  expect(labels()).toContain("Find milk");
  await act(async () => {
    tree?.unmount();
  });
});
