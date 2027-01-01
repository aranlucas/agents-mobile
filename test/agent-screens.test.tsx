import { AccountAgentProvider } from "@/components/app-providers";
import {
  AppRuntimeProvider,
  ConversationProvider,
  type AppRuntime,
  type Conversation,
} from "@/runtime/app-runtime";
import { ScreenSafeArea } from "@/components/screen-safe-area";
import { ScreenSafeArea as WebSafeArea } from "@/components/screen-safe-area.web";
import { TopInsetHandled } from "@/components/top-inset";
import { FlatList, Pressable, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "./render";

const stop = vi.fn();

const addMessage = vi.fn();

const runAgent = vi.fn(async () => undefined);

const setHeaders = vi.fn();

const getToken = vi.fn(async (): Promise<string | null> => "session-jwt");

function TestClient({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

let fitnessStreaming = false;
let currentState: Conversation["state"] = {};
let currentHeaders: Conversation["headers"] = { "x-client-version": "1" };

const runtime: AppRuntime = {
  session: { getToken },
  threads: { list: async () => [], remove: async () => undefined },
  ConversationProvider: ({ agentId, children }) => (
    <ConversationProvider
      value={{
        conversation: {
          stop,
          addMessage,
          isRunning: agentId === "fitness" && fitnessStreaming,
          messages: [],
          state: currentState,
          run: runAgent,
          headers: currentHeaders,
          setHeaders,
        },
        renderToolCall: () => null,
        retryRestore: () => undefined,
      }}
    >
      {children}
    </ConversationProvider>
  ),
  ProductTool: () => null,
};

function accountScreen(userId: string | null, children?: React.ReactNode) {
  return (
    <AccountAgentProvider
      userId={userId}
      Provider={TestClient}
      defaultThrottleMs={0}
      runtimeUrl="https://example.test"
      useSingleEndpoint={false}
    >
      <AppRuntimeProvider value={{ ...runtime, session: { getToken } }}>
        {children}
      </AppRuntimeProvider>
    </AccountAgentProvider>
  );
}

function insets(handled: boolean) {
  return (
    <TopInsetHandled value={handled}>
      <ScreenSafeArea>{null}</ScreenSafeArea>
      <WebSafeArea>{null}</WebSafeArea>
    </TopInsetHandled>
  );
}

/** The composer comes last, after the header's buttons. */
function sendButton(tree: ReactTestRenderer) {
  return tree.root.findAllByType(Pressable).at(-1)!;
}

function inRuntime(element: React.ReactElement) {
  return <AppRuntimeProvider value={runtime}>{element}</AppRuntimeProvider>;
}

function renderScreen(element: React.ReactElement) {
  return render(inRuntime(element));
}

describe("mobile real feature surface", () => {
  beforeEach(() => {
    fitnessStreaming = false;
    currentState = {};
    currentHeaders = { "x-client-version": "1" };
    stop.mockClear();
    addMessage.mockClear();
    getToken.mockReset().mockResolvedValue("session-jwt");
    runAgent.mockReset().mockResolvedValue(undefined);
    setHeaders.mockClear();
  });

  it("restores each agent’s draft across screen remounts while fitness is streaming", async () => {
    const { default: Fitness } = await import("@/app/fitness");
    const { default: Grocery } = await import("@/app/grocery");
    fitnessStreaming = true;
    const tree = await renderScreen(<Fitness />);
    const input = () => tree.root.findByType(TextInput).props;

    const show = async (screen: React.ReactElement) => {
      await act(async () => {
        tree.update(inRuntime(screen));
      });
    };

    await act(async () => {
      input().onChangeText("  Next set ");
    });
    await show(<Grocery />);
    expect(input().value).toBe("");
    await act(async () => {
      input().onChangeText("Apples");
    });
    await show(<Fitness />);
    expect(input().value).toBe("  Next set ");
    const button = sendButton(tree);
    expect(button.findByType(Text).props.children).toBe("Stop");
    expect(button.props.disabled).toBe(false);
    await act(async () => {
      await input().onSubmitEditing();
      button.props.onPress();
    });
    expect(stop).toHaveBeenCalledOnce();
    expect(addMessage).not.toHaveBeenCalled();
    expect(input().value).toBe("  Next set ");

    fitnessStreaming = false;
    await show(<Fitness />);
    await act(async () => {
      await input().onSubmitEditing();
    });
    expect(addMessage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ content: "Next set", role: "user" }),
    );
    await show(<Grocery />);
    expect(input().value).toBe("Apples");
    await show(<Fitness />);
    expect(input().value).toBe("");
  });

  it("clears real agent drafts on sign-out and keeps them across same-account renders", async () => {
    const { default: Travel } = await import("@/app/travel");
    const tree = await render(accountScreen("first", <Travel />));
    const input = () => tree.root.findByType(TextInput).props;
    await act(async () => {
      input().onChangeText("Unsent trip");
    });
    await act(async () => {
      tree.update(accountScreen("first", <Travel />));
    });
    expect(input().value).toBe("Unsent trip");
    await act(async () => {
      tree.update(accountScreen(null));
    });
    await act(async () => {
      tree.update(accountScreen("second", <Travel />));
    });
    expect(input().value).toBe("");
    await act(async () => {
      input().onChangeText("Another plan");
    });
    await act(async () => {
      tree.update(accountScreen("first", <Travel />));
    });
    expect(input().value).toBe("");
    expect(addMessage).not.toHaveBeenCalled();
  });

  it("keeps the shared Kroger header when a non-shopping agent sends during a shopping reply", async () => {
    currentHeaders = { "x-client-version": "1", "X-Kroger-Access-Token": "kroger-live" };
    const { default: Travel } = await import("@/app/travel");
    const tree = await renderScreen(<Travel />);
    const input = tree.root.findByType(TextInput);
    await act(async () => {
      input.props.onChangeText("Plan a trip");
    });
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      "x-client-version": "1",
      "X-Kroger-Access-Token": "kroger-live",
      Authorization: "Bearer session-jwt",
    });
  });

  it("reserves submission while auth is pending and preserves a newer draft", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    getToken.mockReturnValueOnce(promise);
    const { default: Screen } = await import("@/app/travel");
    const tree = await renderScreen(<Screen />);
    const input = tree.root.findByType(TextInput);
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
    expect(sendButton(tree).props.disabled).toBe(true);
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
  });

  it("does not dispatch a send after its screen unmounts during auth refresh", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    getToken.mockReturnValueOnce(promise);
    const { default: Screen } = await import("@/app/travel");
    // Managed by hand: the test unmounts it mid-send.
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(inRuntime(<Screen />));
    });
    const input = tree.root.findByType(TextInput);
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

  it("keeps an unsent draft and displays recovery when shared auth returns no token", async () => {
    getToken.mockResolvedValueOnce(null);
    const { default: Screen } = await import("@/app/travel");
    const tree = await renderScreen(<Screen />);
    const input = tree.root.findByType(TextInput);
    await act(async () => {
      input.props.onChangeText("Keep this draft");
    });
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    expect(input.props.value).toBe("Keep this draft");
    expect(addMessage).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain("Sign in to send your message");
  });

  it("keeps an unsent draft and displays recovery when token refresh rejects", async () => {
    getToken.mockRejectedValueOnce(new Error("Offline"));
    const { default: Screen } = await import("@/app/travel");
    const tree = await renderScreen(<Screen />);
    const input = tree.root.findByType(TextInput);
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
  });

  it("shows an uncertain run outcome without re-adding or replaying the message", async () => {
    runAgent.mockRejectedValueOnce(new Error("Connection dropped"));
    const { default: Screen } = await import("@/app/travel");
    const tree = await renderScreen(<Screen />);
    const input = tree.root.findByType(TextInput);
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
  });

  it("lets the user read earlier messages while a reply grows, until they return or send", async () => {
    const { default: Screen } = await import("@/app/travel");
    const tree = await renderScreen(<Screen />);
    const list = tree.root.findByType(FlatList);
    const scrollToEnd = vi.fn();
    Object.assign(list.props.ref, {
      current: { getNativeScrollRef: () => ({ scrollToEnd }) },
    });
    const grow = () => list.props.onContentSizeChange?.(390, 2000);

    const scrollTo = (y: number) =>
      list.props.onScroll?.({
        nativeEvent: {
          contentOffset: { x: 0, y },
          contentSize: { width: 390, height: 2000 },
          layoutMeasurement: { width: 390, height: 600 },
        },
      });

    // The app's own animated scroll passes through offsets far from the end.
    scrollTo(200);
    scrollTo(900);
    grow();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);

    scrollTo(1400);
    scrollTo(700);
    grow();
    scrollTo(800);
    grow();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);

    // The reply grew by a paragraph while the user scrolled back to its end.
    scrollTo(1300);
    grow();
    expect(scrollToEnd).toHaveBeenCalledTimes(2);

    // A short scroll up still leaves the end, even though returning there would follow again.
    scrollTo(1400);
    scrollTo(1340);
    grow();
    expect(scrollToEnd).toHaveBeenCalledTimes(2);
    scrollTo(1400);

    scrollTo(700);
    const input = tree.root.findByType(TextInput);
    await act(async () => {
      input.props.onChangeText("Next question");
    });
    await act(async () => {
      await input.props.onSubmitEditing();
    });
    grow();
    expect(scrollToEnd).toHaveBeenCalledTimes(3);
  });

  it("insets travel and fitness agent chrome below the status bar", async () => {
    const { default: TravelScreen } = await import("@/app/travel");
    const { default: FitnessScreen } = await import("@/app/fitness");

    const travel = await renderScreen(<TravelScreen />);
    const fitness = await renderScreen(<FitnessScreen />);

    const travelSafe = travel.root.findAllByType(SafeAreaView);
    expect(travelSafe).toHaveLength(1);
    expect(travelSafe[0]?.props.edges).toEqual(["top"]);

    expect(fitness.root.findAllByType(SafeAreaView).map((node) => node.props.edges)).toEqual([
      ["top"],
    ]);
  });

  it("does not repeat the status bar inset below a row that already clears it", async () => {
    const tree = await renderScreen(insets(true));
    expect(tree.root.findByType(SafeAreaView).props.edges).toEqual([]);
    expect(tree.root.findByType("div").props.style.paddingTop).toBe(0);
    await act(async () => {
      tree.update(inRuntime(insets(false)));
    });
    expect(tree.root.findByType(SafeAreaView).props.edges).toEqual(["top"]);
    expect(tree.root.findByType("div").props.style.paddingTop).toBe(
      "env(safe-area-inset-top, 0px)",
    );
  });

  it("renders the wellness agent’s coordinated plans", async () => {
    currentState = {
      weekly_plan: "An active week",
      meal_plan: "Prepare lunches",
      training_plan: "Walk after dinner",
    };

    const { default: WellnessScreen } = await import("@/app/wellness");
    const tree = await renderScreen(<WellnessScreen />);
    const labels = tree.root.findAllByType(Text).map((node) => node.props.children);

    expect(labels).toEqual(
      expect.arrayContaining(["An active week", "Prepare lunches", "Walk after dinner"]),
    );
  });
});
