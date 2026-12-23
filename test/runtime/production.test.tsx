import { createServer } from "node:http";
import { once } from "node:events";
import { Button, TextInput } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi, onTestFinished } from "vitest";
import GroceryScreen from "@/app/grocery";
import { AppProviders } from "@/components/app-providers";
import { RuntimeProvider, SessionAgentProvider } from "@/runtime/session-providers";
import { AuthProvider } from "@/shared-auth";
import { z } from "zod";

const exchange = vi.fn<() => Promise<Response>>();

async function mount(refresh: string | null) {
  const requests = new Map<string, string | undefined>();

  const server = createServer((req, res) => {
    requests.set(req.url!, req.headers.authorization);

    if (req.url === "/agent/grocery/run") {
      res.setHeader("Content-Type", "text/event-stream");
      res.end(
        'data: {"type":"RUN_STARTED","threadId":"test","runId":"run"}\n\ndata: {"type":"RUN_FINISHED","threadId":"test","runId":"run"}\n\n',
      );

      return;
    }

    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(
        req.url === "/session"
          ? { sub: "owner" }
          : { agents: { grocery: { description: "Grocery" } } },
      ),
    );
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = z.object({ port: z.number() }).parse(server.address());
  const transport = fetch;
  // Preserve the HTTPS audience check while keeping all traffic on loopback.
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);

    if (url.pathname === "/api/auth/oauth2/token") return exchange();

    if (url.origin !== "https://gateway.test") throw new Error("Unexpected origin");

    return transport(new Request("http://127.0.0.1:" + address.port + url.pathname, request));
  });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let tree!: ReactTestRenderer;
  onTestFinished(async () => {
    await act(async () => tree?.unmount());
    vi.unstubAllGlobals();
    exchange.mockReset();
    server.close();
    server.closeAllConnections();
  });
  await act(async () => {
    tree = create(
      <AppProviders
        bindings={{
          RuntimeProvider,
          AgentProvider: SessionAgentProvider,
          AuthProvider: (props) => (
            <AuthProvider
              {...props}
              scheme="fixture"
              start={() => {
                throw new Error("Unexpected interactive login");
              }}
            />
          ),
          runtimeUrl: "https://gateway.test",
          clientId: "fixture",
        }}
        tokenCache={{ getToken: async () => refresh, saveToken: async () => {} }}
      >
        <GroceryScreen />
      </AppProviders>,
    );
  });

  return { tree, requests };
}

it("keeps signed-out users out of agent discovery", async () => {
  const { tree, requests } = await mount(null);
  expect(tree.root.findByType(Button).props.title).toBe("Sign in");
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(requests.size).toBe(0);
});

it("offers retry after a failed refresh without opening the conversation", async () => {
  exchange
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ error: "invalid_grant" }, { status: 400 }));
  const { tree, requests } = await mount("refresh");
  expect(tree.root.findByType(Button).props.title).toBe("Retry");
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(requests.size).toBe(0);
  await act(async () => tree.root.findByType(Button).props.onPress());
  expect(tree.root.findByType(Button).props.title).toBe("Sign in");
  expect(exchange).toHaveBeenCalledTimes(2);
});

it("sends the restored bearer to session verification and the SDK run endpoint", async () => {
  exchange.mockResolvedValueOnce(
    Response.json({ access_token: "fixture-access", expires_in: 900 }),
  );
  const { tree, requests } = await mount("refresh");
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
    });
    expect(requests.has("/info")).toBe(true);
    expect(tree.root.findAllByProps({ children: "Send" }).length).toBeGreaterThan(0);
  });
  const input = tree.root.findByType(TextInput);
  await act(async () => input.props.onChangeText("Milk"));
  await act(async () => input.props.onSubmitEditing());
  expect(requests.get("/session")).toBe("Bearer fixture-access");
  expect(requests.get("/agent/grocery/run")).toBe("Bearer fixture-access");
});
