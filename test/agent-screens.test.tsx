import {
  AppRuntimeProvider,
  ConversationProvider,
  type AppRuntime,
  type Conversation,
} from "@/runtime/app-runtime";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

const addMessage = vi.fn();

const runAgent = vi.fn(async () => undefined);

const setHeaders = vi.fn();

const getToken = vi.fn(async () => "session-jwt");

let currentState: Conversation["state"] = {};

const runtime: AppRuntime = {
  session: { getToken, userId: "user-123" },
  ConversationProvider: ({ children }) => (
    <ConversationProvider
      value={{
        conversation: {
          addMessage,
          isRunning: false,
          messages: [],
          state: currentState,
          run: runAgent,
          headers: { "x-client-version": "1" },
          setHeaders,
        },
        renderToolCall: () => null,
      }}
    >
      {children}
    </ConversationProvider>
  ),
  ProductTool: () => null,
};

async function render(element: React.ReactElement) {
  let tree: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppRuntimeProvider value={runtime}>{element}</AppRuntimeProvider>, {
      unstable_isConcurrent: false,
    });
  });

  return tree!;
}

describe("mobile real feature surface", () => {
  beforeEach(() => {
    currentState = {};
    addMessage.mockClear();
    getToken.mockReset().mockResolvedValue("session-jwt");
    runAgent.mockReset().mockResolvedValue(undefined);
    setHeaders.mockClear();
  });

  it("reserves submission while auth is pending and preserves a newer draft", async () => {
    let resolve!: (token: string) => void;
    getToken.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { default: Screen } = await import("@/app/travel");
    const tree = await render(<Screen />);
    const input = tree.root.findByType("TextInput");
    await act(async () => {
      input.props.onChangeText("First message");
    });
    let first!: Promise<void>;
    await act(async () => {
      first = input.props.onSubmitEditing();
      await input.props.onSubmitEditing();
    });
    expect(getToken).toHaveBeenCalledOnce();
    expect(runAgent).not.toHaveBeenCalled();
    expect(tree.root.findByType("Pressable").props.disabled).toBe(true);
    await act(async () => {
      input.props.onChangeText("Next draft");
    });
    await act(async () => {
      resolve("session-jwt");
      await first;
    });
    expect(addMessage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ content: "First message", role: "user" }),
    );
    expect(runAgent).toHaveBeenCalledOnce();
    expect(input.props.value).toBe("Next draft");
    await act(async () => {
      tree.unmount();
    });
  });

  it("does not dispatch a send after its screen unmounts during auth refresh", async () => {
    let resolve!: (token: string) => void;
    getToken.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { default: Screen } = await import("@/app/travel");
    const tree = await render(<Screen />);
    const input = tree.root.findByType("TextInput");
    await act(async () => {
      input.props.onChangeText("Do not send after leaving");
    });
    let pending!: Promise<void>;
    await act(async () => {
      pending = input.props.onSubmitEditing();
    });
    await act(async () => {
      tree.unmount();
    });
    await act(async () => {
      resolve("session-jwt");
      await pending;
    });
    expect(setHeaders).not.toHaveBeenCalled();
    expect(addMessage).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("keeps an unsent draft and displays recovery when token refresh rejects", async () => {
    getToken.mockRejectedValueOnce(new Error("Offline"));
    const { default: Screen } = await import("@/app/travel");
    const tree = await render(<Screen />);
    const input = tree.root.findByType("TextInput");
    await act(async () => {
      input.props.onChangeText("Keep this draft");
    });
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    expect(input.props.value).toBe("Keep this draft");
    expect(setHeaders).not.toHaveBeenCalled();
    expect(addMessage).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain("Your message was not sent.");
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    expect(addMessage).toHaveBeenCalledOnce();
    expect(runAgent).toHaveBeenCalledOnce();
    expect(JSON.stringify(tree.toJSON())).not.toContain("Your message was not sent.");
    await act(async () => {
      tree.unmount();
    });
  });

  it("shows an uncertain run outcome without re-adding or replaying the message", async () => {
    runAgent.mockRejectedValueOnce(new Error("Connection dropped"));
    const { default: Screen } = await import("@/app/travel");
    const tree = await render(<Screen />);
    const input = tree.root.findByType("TextInput");
    await act(async () => {
      input.props.onChangeText("A single request");
    });
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    const originalMessage = addMessage.mock.calls[0]?.[0];
    expect(originalMessage).toMatchObject({ content: "A single request" });
    expect(input.props.value).toBe("");
    expect(JSON.stringify(tree.toJSON())).toContain("reply could not be confirmed");
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    expect(addMessage).toHaveBeenCalledOnce();
    expect(runAgent).toHaveBeenCalledOnce();
    await act(async () => {
      tree.unmount();
    });
  });

  it("insets travel and fitness agent chrome below the status bar", async () => {
    const { default: TravelScreen } = await import("@/app/travel");
    const { default: FitnessScreen } = await import("@/app/fitness");

    const travel = await render(<TravelScreen />);
    const fitness = await render(<FitnessScreen />);

    const travelSafe = travel.root.findAllByType("SafeAreaView");
    expect(travelSafe).toHaveLength(1);
    expect(travelSafe[0]?.props.edges).toEqual(["top"]);

    expect(fitness.root.findAllByType("SafeAreaView").map((node) => node.props.edges)).toEqual([
      ["top"],
    ]);

    await act(async () => {
      travel.unmount();
      fitness.unmount();
    });
  });

  it("renders the wellness agent’s coordinated plans", async () => {
    currentState = {
      weekly_plan: "An active week",
      meal_plan: "Prepare lunches",
      training_plan: "Walk after dinner",
    };

    const { default: WellnessScreen } = await import("@/app/wellness");
    const tree = await render(<WellnessScreen />);
    const labels = tree.root.findAllByType("Text").map((node) => node.props.children);

    expect(labels).toEqual(
      expect.arrayContaining(["An active week", "Prepare lunches", "Walk after dinner"]),
    );

    await act(async () => {
      tree.unmount();
    });
  });
});
