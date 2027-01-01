import { useEffect } from "react";
import { CopilotKitProvider, useCopilotKit } from "@copilotkit/react-native/headless";
import type { ReactNode } from "react";
import { Pressable, Text, TextInput } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import GroceryScreen from "@/app/grocery";
import { AppProviders } from "@/components/app-providers";
import { AppRuntimeProvider, type AppRuntime } from "@/runtime/app-runtime";
import { adaptConversation } from "@/runtime/sdk-conversation";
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function runtimeInfo() {
  return Response.json({ agents: { grocery: { description: "Grocery" } } });
}

/** The open conversation's private agent. */
function openAgent(client: ReturnType<typeof useCopilotKit>["copilotkit"]) {
  const agent = Object.values(client.agents).find((each) => each.agentId?.startsWith("grocery:"));

  if (!agent) throw new Error("SDK discovery did not provide the grocery agent");

  return agent;
}

async function renderGrocery(discover = async () => runtimeInfo()) {
  // React Native exposes window; the SDK deliberately skips runtime discovery in SSR.
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  const requests = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (new Request(input).url !== "https://runtime.example.test/info")
      throw new Error(`Unexpected SDK request: ${new Request(input).url}`);

    return discover();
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
    session: { getToken: async () => "fixture-token" },
    threads: { list: async () => [], remove: async () => undefined },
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
          clientId: "fixture-key",
          runtimeUrl: "https://runtime.example.test",
        }}
      >
        <CaptureClient />
        <GroceryScreen />
      </AppProviders>,
    );
  });

  if (!client || !tree) throw new Error("SDK provider did not mount");

  return { client, tree, requests };
}

it("keeps drafts through discovery and reconnects without sending or replaying a message", async () => {
  const first = Promise.withResolvers<Response>();
  const retry = Promise.withResolvers<Response>();
  const discover = vi.fn(async () => retry.promise).mockReturnValueOnce(first.promise);
  const { client, tree, requests } = await renderGrocery(discover);
  const dispatch = vi.spyOn(client, "runAgent");
  const input = tree.root.findByType(TextInput);
  const button = tree.root.findAllByType(Pressable).at(-1)!;

  await act(async () => {
    input.props.onChangeText("  Find milk  ");
  });
  expect(button.props.disabled).toBe(true);
  await act(async () => {
    await input.props.onSubmitEditing();
  });
  expect(requests).toHaveBeenCalledOnce();
  expect(input.props.value).toBe("  Find milk  ");
  expect(dispatch).not.toHaveBeenCalled();

  await act(async () => {
    first.reject(new Error("Offline"));
  });
  expect(button.props.disabled).toBe(false);
  expect(button.findByType(Text).props.children).toBe("Retry");
  const reconnect = button.props.onPress;
  await act(async () => {
    reconnect();
    reconnect();
  });
  expect(button.props.disabled).toBe(true);
  expect(requests).toHaveBeenCalledTimes(2);
  await act(async () => {
    retry.resolve(runtimeInfo());
  });
  expect(input.props.value).toBe("  Find milk  ");
  expect(button.props.disabled).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();

  requests.mockResolvedValueOnce(
    new Response(
      'data: {"type":"RUN_STARTED","threadId":"t","runId":"r"}\n\n' +
        'data: {"type":"RUN_FINISHED","threadId":"t","runId":"r"}\n\n',
      { headers: { "Content-Type": "text/event-stream" } },
    ),
  );
  await act(async () => {
    await button.props.onPress();
  });
  const agent = openAgent(client);
  expect(dispatch).toHaveBeenCalledExactlyOnceWith({ agent });
  expect(agent.messages).toMatchObject([{ role: "user", content: "Find milk" }]);
  expect(input.props.value).toBe("");
  expect(tree.root.findAllByProps({ accessibilityRole: "alert" })).toHaveLength(0);
  expect(requests.mock.calls.map(([url]) => new URL(new Request(url).url).pathname)).toEqual([
    "/info",
    "/info",
    "/agent/grocery/run",
  ]);
  const [url, init] = requests.mock.calls.at(-1)!;
  const request = new Request(url, init);
  expect(await request.json()).toMatchObject({
    tools: expect.arrayContaining([
      expect.objectContaining({
        name: "show_product_results",
        parameters: expect.objectContaining({
          properties: expect.objectContaining({
            products: expect.objectContaining({ type: "array", minItems: 1, maxItems: 10 }),
          }),
        }),
      }),
    ]),
  });
  await act(async () => tree.unmount());
});

it("shows the first update immediately and coalesces bursts without dropping the last update", async () => {
  const { client, tree } = await renderGrocery();
  const agent = openAgent(client);

  const show = (content: string) =>
    agent.setMessages([{ role: "assistant", id: "reply", content }]);

  const labels = () => tree.root.findAllByType(Text).map((node) => node.props.children);
  vi.useFakeTimers();
  await act(async () => show("Whole"));
  expect(labels()).toContain("Whole");
  await act(async () => show("Whole m"));
  expect(labels()).toContain("Whole");
  await act(async () => {
    show("Whole milk");
    agent.setState({ meal_plan: "Lunch" });
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(labels()).toContain("Whole milk");
  expect(labels()).toContain("Lunch");
  await act(async () => tree.unmount());
});

it("uses the installed SDK for discovery, live conversation updates, authenticated dispatch, and product rendering", async () => {
  const { client, tree } = await renderGrocery();
  const agent = openAgent(client);
  expect(
    client.getTool({ toolName: "show_product_results", agentId: agent.agentId }),
  ).toMatchObject({ agentId: agent.agentId, handler: expect.any(Function) });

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

  const labels = () => tree.root.findAllByType(Text).map((node) => node.props.children);

  expect(labels()).toContain("Dinner");
  expect(labels()).toContain("ready");
  expect(labels()).toContain("Here are your results.");
  expect(labels()).toContain("Organic Whole Milk");

  let dispatchedHeaders: typeof client.headers | undefined;

  const dispatch = vi.spyOn(client, "runAgent").mockImplementation(async () => {
    dispatchedHeaders = { ...client.headers };

    return { result: undefined, newMessages: [] };
  });

  const input = tree.root.findByType(TextInput);
  await act(async () => {
    input.props.onChangeText("  Find milk  ");
  });
  await act(async () => {
    await input.props.onSubmitEditing();
  });

  expect(dispatchedHeaders).toMatchObject({
    Authorization: "Bearer fixture-token",
  });
  expect(agent.messages.at(-1)).toMatchObject({ role: "user", content: "Find milk" });
  expect(dispatch).toHaveBeenCalledExactlyOnceWith({ agent });
  expect(input.props.value).toBe("");
  expect(labels()).toContain("Find milk");
  await act(async () => tree.unmount());
});

it("gives compiled screens a new message list when the SDK adds to its own in place", async () => {
  const { client, tree } = await renderGrocery();
  const agent = openAgent(client);

  const adapt = () => adaptConversation(agent, client, [false, () => undefined]).messages;
  const before = adapt();
  await act(async () => agent.addMessage({ id: "sent", role: "user", content: "Find milk" }));

  expect(before).toEqual([]);
  expect(adapt()).toMatchObject([{ id: "sent", content: "Find milk" }]);
  await act(async () => tree.unmount());
});

it("stops the active SDK request and returns to Send without a failure alert", async () => {
  const { tree, requests } = await renderGrocery();
  const input = tree.root.findByType(TextInput);
  const button = tree.root.findAllByType(Pressable).at(-1)!;
  const stream = Promise.withResolvers<Response>();
  requests.mockReturnValueOnce(stream.promise).mockResolvedValueOnce(Response.json({}));
  await act(async () => {
    input.props.onChangeText("Find milk");
  });
  let run!: Promise<void>;
  await act(async () => {
    run = button.props.onPress();
  });
  expect(button.findByType(Text).props.children).toBe("Stop");
  expect(button.props.disabled).toBe(false);

  await act(async () => {
    button.props.onPress();
  });
  const [url, init] = requests.mock.calls.at(-1)!;
  const stop = new Request(url, init);
  expect(stop.method).toBe("POST");
  expect(stop.url).toMatch(/^https:\/\/runtime.example.test\/agent\/grocery\/stop\//);
  await act(async () => {
    stream.resolve(
      new Response(
        'data: {"type":"RUN_STARTED","threadId":"t","runId":"r"}\n\ndata: {"type":"RUN_FINISHED","threadId":"t","runId":"r"}\n\n',
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    await run;
  });
  expect(button.findByType(Text).props.children).toBe("Send");
  expect(tree.root.findAllByProps({ accessibilityRole: "alert" })).toHaveLength(0);
  await act(async () => tree.unmount());
});

it("does not report product results as unavailable while the call is still arriving", async () => {
  const { tree, requests } = await renderGrocery();
  const input = tree.root.findByType(TextInput);
  const button = tree.root.findAllByType(Pressable).at(-1)!;
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();

  const emit = (event: Record<string, string>) =>
    act(async () => {
      await writer.write(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
      // Longer than the provider's 50 ms throttle.
      await new Promise((resolve) => {
        setTimeout(resolve, 80);
      });
    });

  const labels = () => tree.root.findAllByType(Text).map((node) => node.props.children);

  requests.mockResolvedValueOnce(
    new Response(readable, { headers: { "Content-Type": "text/event-stream" } }),
  );
  await act(async () => {
    input.props.onChangeText("Find milk");
  });
  await act(async () => {
    void button.props.onPress();
  });
  await emit({ type: "RUN_STARTED", threadId: "t", runId: "r" });
  await emit({
    type: "TOOL_CALL_START",
    toolCallId: toolCall.id,
    toolCallName: toolCall.function.name,
  });
  expect(button.findByType(Text).props.children).toBe("Stop");
  expect(labels()).not.toContain("Product results unavailable");

  await emit({
    type: "TOOL_CALL_ARGS",
    toolCallId: toolCall.id,
    delta: toolCall.function.arguments,
  });
  expect(labels()).toContain("Organic Whole Milk");
  await act(async () => tree.unmount());
});
