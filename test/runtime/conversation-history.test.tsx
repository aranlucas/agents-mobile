import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { Pressable, Text, TextInput } from "react-native";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import TravelScreen from "@/app/travel";
import { AccountAgentProvider } from "@/components/app-providers";
import { AppRuntimeProvider } from "@/runtime/app-runtime";
import { SdkConversationProvider, SdkProductTool } from "@/runtime/sdk-runtime";
import { createThreadStore } from "@/utils/thread-store";

// The real screen, thread store and SDK against a scripted gateway.
const GATEWAY = "https://gateway.test";

const started = { type: "RUN_STARTED", threadId: "t", runId: "r" };

const finished = { type: "RUN_FINISHED", threadId: "t", runId: "r" };

function sse(events: object[]) {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}

function eventStream(body: BodyInit) {
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

/** What /connect sends for a stored conversation with no reply in progress. */
function history(question: string, answer: string, state = {}) {
  return eventStream(
    sse([
      started,
      { type: "STATE_SNAPSHOT", snapshot: state },
      {
        type: "MESSAGES_SNAPSHOT",
        messages: [
          { id: `q-${question}`, role: "user", content: question },
          { id: `a-${question}`, role: "assistant", content: answer },
        ],
      },
      finished,
    ]),
  );
}

/** A reply the test sends piece by piece. */
function liveReply() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;

  const body = new ReadableStream<Uint8Array>({
    start: (value) => {
      controller = value;
    },
  });

  const send = (...events: object[]) => controller.enqueue(encoder.encode(sse(events)));

  return {
    response: eventStream(body),
    begin: () =>
      send(started, { type: "TEXT_MESSAGE_START", messageId: "reply", role: "assistant" }),
    say: (delta: string) => send({ type: "TEXT_MESSAGE_CONTENT", messageId: "reply", delta }),
    end() {
      send({ type: "TEXT_MESSAGE_END", messageId: "reply" }, finished);
      controller.close();
    },
  };
}

function thread(id: string, name: string | null, updatedAt: string) {
  return { id, name, updatedAt };
}

const kyoto = thread("kyoto", "Plan Kyoto", "2026-03-02T10:00:00Z");

const lisbon = thread("lisbon", "Plan Lisbon", "2026-03-01T10:00:00Z");

const gateway = {
  info: vi.fn<() => Promise<Response>>(),
  list: vi.fn<(account: string) => Promise<Response>>(),
  connect: vi.fn<(threadId: string) => Promise<Response>>(),
  run: vi.fn<(threadId: string) => Promise<Response>>(),
  remove: vi.fn<(threadId: string, agentId: string) => Promise<Response>>(),
  stop: vi.fn<() => void>(),
};

const threadIdSchema = z.object({ threadId: z.string() });

const deletionSchema = z.object({ agentId: z.string() });

beforeEach(() => {
  // React Native exposes window; the SDK deliberately skips runtime discovery in SSR.
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  gateway.list
    .mockReset()
    .mockImplementation(async () => Response.json({ threads: [lisbon, kyoto], nextCursor: null }));
  gateway.connect
    .mockReset()
    .mockImplementation(async (id) =>
      id === "kyoto"
        ? history("Plan Kyoto", "Three days in Kyoto", { destination: "Kyoto, Japan" })
        : history("Plan Lisbon", "A week in Lisbon", { destination: "Lisbon, Portugal" }),
    );
  gateway.info
    .mockReset()
    .mockImplementation(async () => Response.json({ agents: { travel: { description: "" } } }));
  gateway.run.mockReset();
  gateway.remove.mockReset().mockImplementation(async () => Response.json({ deleted: true }));
  gateway.stop.mockReset();

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    const route = `${request.method} ${pathname}`;

    if (origin !== GATEWAY) throw new Error(`Unexpected origin: ${origin}`);

    if (route === "GET /info") return gateway.info();

    if (route === "GET /threads") {
      expect(searchParams.get("agentId")).toBe("travel");

      return gateway.list(request.headers.get("Authorization") ?? "");
    }

    if (route === "POST /agent/travel/connect")
      return gateway.connect(threadIdSchema.parse(await request.json()).threadId);

    if (route === "POST /agent/travel/run")
      return gateway.run(threadIdSchema.parse(await request.json()).threadId);

    if (pathname.startsWith("/agent/travel/stop/")) {
      gateway.stop();

      return Response.json({});
    }

    if (route.startsWith("DELETE /threads/"))
      return gateway.remove(
        pathname.slice("/threads/".length),
        deletionSchema.parse(await request.json()).agentId,
      );

    throw new Error(`Unexpected request: ${route}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function app(userId: string) {
  const getToken = async () => `${userId}-token`;

  return (
    <AccountAgentProvider
      userId={userId}
      Provider={CopilotKitProvider}
      defaultThrottleMs={0}
      runtimeUrl={GATEWAY}
      useSingleEndpoint={false}
    >
      <AppRuntimeProvider
        value={{
          session: { getToken },
          threads: createThreadStore({ runtimeUrl: GATEWAY, getToken }),
          ConversationProvider: SdkConversationProvider,
          ProductTool: SdkProductTool,
        }}
      >
        <TravelScreen />
      </AppRuntimeProvider>
    </AccountAgentProvider>
  );
}

/** A node's own text, without the text of the elements inside it. */
function ownText(node: ReactTestInstance) {
  return node.children.filter((child): child is string => !(child instanceof Object)).join("");
}

async function launch(userId = "first") {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(app(userId));
  });
  onTestFinished(async () => {
    await act(async () => tree.unmount());
  });

  /** Everything on screen, including the open history list. */
  const text = () => tree.root.findAllByType(Text).map(ownText).join("\n");

  const button = (label: string) => {
    const match = tree.root
      .findAllByType(Pressable)
      .find(
        (node) =>
          node.props.accessibilityLabel === label ||
          node.findAllByType(Text).some((child) => ownText(child) === label),
      );

    if (!match) throw new Error(`No “${label}” button in:\n${text()}`);

    return match;
  };

  return {
    text,
    button,
    async shows(...expected: string[]) {
      await vi.waitFor(async () => {
        await act(async () => {
          await new Promise((resolve) => setImmediate(resolve));
        });

        for (const value of expected) expect(text()).toContain(value);
      });
    },
    async press(label: string) {
      await act(async () => {
        void button(label).props.onPress();
      });
    },
    async send(content: string) {
      await act(async () => tree.root.findByType(TextInput).props.onChangeText(content));
      await act(async () => {
        void button("Send").props.onPress();
      });
    },
    async switchAccount(nextUserId: string) {
      await act(async () => tree.update(app(nextUserId)));
    },
  };
}

it("resumes the most recent conversation, and reopens an older one with its summary", async () => {
  const screen = await launch();
  await screen.shows("Three days in Kyoto", "Kyoto, Japan");

  await screen.press("Chat history");
  await screen.press("Open Plan Lisbon");
  await screen.shows("A week in Lisbon", "Lisbon, Portugal");
  expect(screen.text()).not.toContain("Kyoto");
});

it("resumes when the agent is discovered after the list has loaded", async () => {
  const info = Promise.withResolvers<Response>();
  gateway.info.mockReturnValueOnce(info.promise);
  const screen = await launch();
  await vi.waitFor(() => expect(gateway.list).toHaveBeenCalledOnce());
  await act(async () => info.resolve(Response.json({ agents: { travel: { description: "" } } })));
  await screen.shows("Three days in Kyoto", "Kyoto, Japan");
  expect(gateway.info).toHaveBeenCalledOnce();
});

it("does not replace a chat started while the most recent one was still being found", async () => {
  const list = Promise.withResolvers<Response>();
  gateway.list.mockReturnValueOnce(list.promise);
  const screen = await launch();
  expect(screen.text()).toContain("Opening conversation…");

  await screen.press("New chat");
  await act(async () => list.resolve(Response.json({ threads: [kyoto] })));
  await screen.press("Chat history");
  await screen.shows("Plan Kyoto");
  expect(gateway.connect).not.toHaveBeenCalled();
});

it("keeps a streaming reply in its own thread while another one is open", async () => {
  const reply = liveReply();
  gateway.run.mockResolvedValueOnce(reply.response);
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  await screen.send("Add a tea ceremony");
  reply.begin();
  reply.say("Booked for ");
  await screen.shows("Booked for");

  await screen.press("Chat history");
  await screen.press("Open Plan Lisbon");
  await screen.shows("A week in Lisbon");
  reply.say("Tuesday");
  await screen.press("Chat history");
  await screen.shows("Replying…");
  expect(screen.text()).not.toContain("Booked for");
  expect(screen.text()).not.toContain("Add a tea ceremony");
  expect(screen.button("Send")).toBeDefined();

  await screen.press("Open Plan Kyoto");
  await screen.shows("Three days in Kyoto", "Add a tea ceremony", "Booked for Tuesday");
  expect(screen.text()).not.toContain("Lisbon");
  reply.say(" at noon");
  reply.end();
  await screen.shows("Booked for Tuesday at noon", "Send");
  expect(gateway.run).toHaveBeenCalledExactlyOnceWith("kyoto");
  expect(gateway.stop).not.toHaveBeenCalled();
});

it("loads the stored reply when it finished while another thread was open", async () => {
  const reply = liveReply();
  gateway.run.mockResolvedValueOnce(reply.response);
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  await screen.send("Add a tea ceremony");
  reply.begin();
  await screen.press("New chat");
  expect(screen.text()).not.toContain("Kyoto");
  await act(async () => reply.end());
  await screen.press("Chat history");
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
    });
    expect(screen.text()).not.toContain("Replying…");
  });

  gateway.connect.mockResolvedValueOnce(history("Add a tea ceremony", "Booked for Tuesday"));
  await screen.press("Open Plan Kyoto");
  await screen.shows("Booked for Tuesday");
});

it("loads the whole conversation after following a reply that was already running", async () => {
  const reply = liveReply();
  gateway.connect.mockResolvedValueOnce(reply.response);
  const screen = await launch();
  await screen.shows("Opening conversation…");
  // The gateway replays only the running reply: no question, and nothing before it.
  reply.begin();
  reply.say("Three days");
  await screen.shows("Three days", "Still replying.");
  reply.end();
  await screen.shows("Plan Kyoto", "Three days in Kyoto");
  expect(screen.text()).not.toContain("Still replying.");
});

it("restores history when a replay ends before the first reply token", async () => {
  gateway.connect.mockResolvedValueOnce(eventStream(sse([started, finished])));
  const screen = await launch();
  await screen.shows("Plan Kyoto", "Three days in Kyoto", "Kyoto, Japan");
  expect(gateway.connect.mock.calls).toEqual([["kyoto"], ["kyoto"]]);
  expect(gateway.run).not.toHaveBeenCalled();
});

it("offers a manual retry if the second connection still lacks history", async () => {
  gateway.connect
    .mockResolvedValueOnce(eventStream(sse([started, finished])))
    .mockResolvedValueOnce(eventStream(sse([started, finished])));
  const screen = await launch();
  await screen.shows("Couldn’t open this conversation.");
  expect(gateway.connect).toHaveBeenCalledTimes(2);
  await screen.press("Try again");
  await screen.shows("Three days in Kyoto");
  expect(gateway.run).not.toHaveBeenCalled();
});

it("says when a conversation cannot be opened, blocks sending into it, and retries", async () => {
  gateway.connect
    .mockResolvedValueOnce(Response.json({ error: "state_unavailable" }, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ error: "state_unavailable" }, { status: 500 }));
  const screen = await launch();
  await screen.shows("Couldn’t open this conversation.");
  await screen.press("Try again");
  await screen.shows("Three days in Kyoto");
});

it("never shows one account’s threads to the next, even when a list arrives late", async () => {
  const screen = await launch("first");
  await screen.shows("Three days in Kyoto");
  const late = Promise.withResolvers<Response>();
  gateway.list.mockReturnValueOnce(late.promise);
  await screen.press("Chat history");
  expect(screen.text()).toContain("Plan Lisbon");

  gateway.list.mockImplementation(async (authorization) =>
    Response.json({
      threads:
        authorization === "Bearer second-token"
          ? [thread("oslo", "Plan Oslo", "2026-03-03T10:00:00Z")]
          : [kyoto, lisbon],
    }),
  );
  gateway.connect.mockImplementation(async () => history("Plan Oslo", "Fjords first"));
  await screen.switchAccount("second");
  expect(screen.text()).not.toMatch(/Kyoto|Lisbon/);
  await act(async () => late.resolve(Response.json({ threads: [kyoto, lisbon] })));
  await screen.shows("Fjords first");
  await screen.press("Chat history");
  await screen.shows("Open now");
  expect(screen.text()).not.toMatch(/Kyoto|Lisbon/);
});

it("leaves a clean new chat after deleting the open conversation", async () => {
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  await screen.press("Chat history");
  await screen.press("Delete Plan Kyoto");
  expect(gateway.remove).not.toHaveBeenCalled();
  await screen.press("Delete chat");
  await screen.press("Close");
  expect(gateway.remove).toHaveBeenCalledExactlyOnceWith("kyoto", "travel");
  expect(screen.text()).not.toContain("Kyoto");

  gateway.run.mockResolvedValueOnce(eventStream(sse([started, finished])));
  await screen.send("Plan Rome");
  await screen.shows("Plan Rome");
  expect(gateway.run).toHaveBeenCalledOnce();
  expect(gateway.run).not.toHaveBeenCalledWith("kyoto");
});

it("puts the row back after a failed delete, without losing the reply it was receiving", async () => {
  const reply = liveReply();
  gateway.run.mockResolvedValueOnce(reply.response);
  const deletion = Promise.withResolvers<Response>();
  gateway.remove.mockReturnValueOnce(deletion.promise);
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  await screen.send("Add a tea ceremony");
  reply.begin();
  await screen.press("Chat history");
  await screen.press("Delete Plan Kyoto");
  await screen.press("Delete chat");
  expect(screen.text()).not.toContain("Plan Kyoto");

  await act(async () => deletion.resolve(Response.json({}, { status: 500 })));
  await screen.shows("Couldn’t delete “Plan Kyoto”.");
  expect(screen.text().indexOf("\nPlan Kyoto")).toBeLessThan(screen.text().indexOf("Plan Lisbon"));
  expect(gateway.stop).not.toHaveBeenCalled();
  await screen.press("Open Plan Kyoto");
  reply.say("Booked for Tuesday");
  reply.end();
  await screen.shows("Booked for Tuesday");
});

it("says so when a delete fails after the list was closed", async () => {
  const deletion = Promise.withResolvers<Response>();
  gateway.remove.mockReturnValueOnce(deletion.promise);
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  await screen.press("Chat history");
  await screen.press("Delete Plan Lisbon");
  await screen.press("Delete chat");
  await screen.press("Close");
  await act(async () => deletion.reject(new TypeError("Network request failed")));
  await screen.shows("Couldn’t delete “Plan Lisbon”.");

  await screen.press("Chat history");
  await screen.shows("Couldn’t delete “Plan Lisbon”.", "Open now");
  await screen.press("Close");
  expect(screen.text()).not.toContain("Couldn’t delete");
});

it("stops a reply once its conversation is really deleted", async () => {
  const reply = liveReply();
  gateway.run.mockResolvedValueOnce(reply.response);
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  await screen.send("Add a tea ceremony");
  reply.begin();
  await screen.press("Chat history");
  await screen.press("Delete Plan Kyoto");
  await screen.press("Delete chat");
  await vi.waitFor(() => expect(gateway.stop).toHaveBeenCalledOnce());
  await act(async () => reply.end());
});

it("keeps a loaded list when a refresh fails, and tells offline from failed", async () => {
  const screen = await launch();
  await screen.shows("Three days in Kyoto");
  gateway.list.mockRejectedValueOnce(new TypeError("Network request failed"));
  await screen.press("Chat history");
  await screen.shows("You seem to be offline.", "Plan Lisbon");

  gateway.list.mockResolvedValueOnce(Response.json({}, { status: 500 }));
  await screen.press("Try again");
  await screen.shows("Couldn’t refresh.", "Plan Lisbon");

  await screen.press("Try again");
  await vi.waitFor(() => expect(screen.text()).not.toContain("Couldn’t refresh."));
});

it("lets the first launch retry, or start a chat, when no list could be loaded", async () => {
  gateway.list.mockRejectedValueOnce(new TypeError("Network request failed"));
  const screen = await launch();
  await screen.shows("You seem to be offline", "You can start a new one here.");
  await screen.press("Try again");
  await screen.shows("Three days in Kyoto");
});
