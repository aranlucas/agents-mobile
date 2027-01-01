import { z } from "zod";
import type { ReactNode } from "react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import History from "lucide-react-native/icons/history";
import SquarePen from "lucide-react-native/icons/square-pen";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputKeyPressEvent,
} from "react-native";
import { ChatHistory } from "@/components/chat-history";
import { ScreenSafeArea } from "@/components/screen-safe-area";
import {
  useAgentDrafts,
  useAppRuntime,
  useConversation,
  type Conversation,
  type Session,
} from "@/runtime/app-runtime";
import { useThreads, type Threads } from "@/runtime/use-threads";
import type { ToolCall, useAgent } from "@copilotkit/react-native/headless";
import { NativeMarkdown } from "@/native-markdown";
import type { FitnessState, GroceryState, TripState, WellnessState } from "@/types";
import type { AgentId } from "@/types";
import { runWithCurrentToken, SignedOutError } from "@/utils/copilotkit-auth";

type AgentState = TripState | GroceryState | FitnessState | WellnessState;

type AgentScreenConfig<TState extends AgentState> = {
  id: AgentId;
  summarySchema: z.ZodType<TState>;
  title: string;
  subtitle: string;
  placeholder: string;
  accentColor: string;
  renderSummary: (state: TState) => ReactNode;
};

type Props<TState extends AgentState> = {
  config: AgentScreenConfig<TState>;
  /** Tools the agent can call. Mounted once per live conversation. */
  tools?: ReactNode;
};

type DisplayMessage = { id: string; role: "user" | "assistant"; content: string };

type DisplayToolCall = {
  id: string;
  kind: "tool-call";
  toolCall: ToolCall;
};

type DisplayItem = DisplayMessage | DisplayToolCall;

type AgentMessage = NonNullable<ReturnType<typeof useAgent>["agent"]>["messages"][number];

/** How far up from the end, in points, the user must scroll before the chat stops following. */
const LEAVE_END = 40;

/** How close to the end counts as returning. Wider, because a reply grows while they scroll. */
const RETURN_TO_END = 120;

/** The DOM event for a plain Enter. An Enter that confirms an IME suggestion has key code 229. */
const plainEnterSchema = z.object({
  key: z.literal("Enter"),
  keyCode: z.literal(13),
  shiftKey: z.literal(false),
});

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().optional().catch(undefined),
  id: z.string().optional().catch(undefined),
  toolCalls: z.array(z.unknown()).optional().catch(undefined),
});

const toolCallSchema = z.object({
  id: z.string().optional().catch(undefined),
  function: z.object({
    name: z.string(),
    arguments: z.string().catch("{}"),
  }),
});

function toDisplayItems(message: AgentMessage, index: number): DisplayItem[] {
  const parsed = messageSchema.safeParse(message);

  if (!parsed.success) return [];

  const msg = parsed.data;
  const role = msg.role;
  const id = msg.id ?? `${role}-${index}`;
  const items: DisplayItem[] = [];

  if (msg.content) items.push({ id, role, content: msg.content });

  if (role !== "assistant") return items;

  for (const [toolIndex, value] of (msg.toolCalls ?? []).entries()) {
    const parsedCall = toolCallSchema.safeParse(value);

    if (!parsedCall.success) continue;

    const call = parsedCall.data;
    const callId = call.id ?? `${id}-tool-${toolIndex}`;
    // Keep partial streaming JSON raw for the SDK's tolerant argument parser.
    const raw: ToolCall = { id: callId, type: "function", function: call.function };
    items.push({ id: callId, kind: "tool-call", toolCall: raw });
  }

  return items;
}

/**
 * Sends a message and returns what to tell the user if it failed. Kept out of the component:
 * React Compiler skips components with conditionals inside try/catch, which would leave the
 * whole chat screen unmemoized.
 */
async function sendMessage({
  agent,
  agentId,
  content,
  session: { getToken, shoppingToken },
  isMounted,
  onAdded,
}: {
  agent: Conversation;
  agentId: AgentId;
  content: string;
  session: Session;
  isMounted: () => boolean;
  onAdded: () => void;
}): Promise<string | undefined> {
  let added = false;

  try {
    await runWithCurrentToken({
      copilotkit: agent,
      getToken: async () => {
        const token = await getToken();

        if (!isMounted()) throw new Error("Conversation closed during authentication");

        return token;
      },
      // Headers are shared by every tab. Only shopping agents set the Kroger token, and the
      // others keep it so an overlapping grocery or wellness reply can still make follow-up runs.
      shoppingToken:
        agentId === "grocery" || agentId === "wellness"
          ? shoppingToken
          : agent.headers["X-Kroger-Access-Token"],
      run: () => {
        if (!isMounted()) return Promise.resolve();

        agent.addMessage({
          id: `user_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          role: "user",
          content,
        });
        added = true;
        onAdded();

        return agent.run();
      },
    });

    return undefined;
  } catch (error) {
    if (error instanceof SignedOutError) return error.message;

    return added
      ? "Your message is in the conversation, but the reply could not be confirmed. Check the conversation before sending it again."
      : "Your message was not sent. Check your connection and sign-in, then try again.";
  }
}

export function AgentScreen<TState extends AgentState>(props: Props<TState>) {
  const { ConversationProvider } = useAppRuntime();
  const { id: agentId } = props.config;
  const threads = useThreads(agentId);
  const [showHistory, setShowHistory] = useState(false);

  // Leaving a conversation mid-reply keeps it mounted, off screen, until the reply has settled.
  return (
    <>
      {threads.live.map(({ id, restore, deleted }) => (
        <ConversationProvider key={id} agentId={agentId} threadId={id} restore={restore}>
          {props.tools}
          {id === threads.openId ? (
            <AgentScreenContent
              {...props}
              threads={threads}
              deleteError={showHistory ? undefined : threads.deleteError}
              onShowHistory={() => {
                threads.refresh();
                setShowHistory(true);
              }}
            />
          ) : (
            <BackgroundReply deleted={deleted} onSettled={() => threads.settle(id)} />
          )}
        </ConversationProvider>
      ))}
      <ChatHistory
        agentId={agentId}
        accentColor={props.config.accentColor}
        threads={threads}
        visible={showHistory}
        onClose={() => {
          setShowHistory(false);
          threads.dismissDeleteError();
        }}
      />
    </>
  );
}

function BackgroundReply({ deleted, onSettled }: { deleted: boolean; onSettled: () => void }) {
  const { conversation } = useConversation();
  const isRunning = conversation?.isRunning ?? false;

  const settle = useEffectEvent(onSettled);
  const stop = useEffectEvent(() => conversation?.stop());

  useEffect(() => {
    if (!isRunning) settle();
    else if (deleted) stop();
  }, [deleted, isRunning]);

  return null;
}

function AgentScreenContent<TState extends AgentState>({
  config,
  threads,
  deleteError,
  onShowHistory,
}: Props<TState> & {
  threads: Threads;
  /** A deletion that failed after the list was closed. */
  deleteError: string | undefined;
  onShowHistory: () => void;
}) {
  const [drafts, setDrafts] = useAgentDrafts();
  const agentId = config.id;
  const input = drafts[agentId] ?? "";
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sendError, setSendError] = useState<string>();
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);
  const scrollRef = useRef<FlatList<DisplayItem>>(null);
  // Follow the newest message until the user scrolls up to read, and again once they return.
  const following = useRef(true);
  const lastOffset = useRef(0);

  function onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    const fromEnd = contentSize.height - layoutMeasurement.height - contentOffset.y;

    // Far from the end, only the user moves up: the app's own scroll to the end moves down.
    if (contentOffset.y < lastOffset.current) following.current = fromEnd <= LEAVE_END;
    else if (contentOffset.y > lastOffset.current && fromEnd <= RETURN_TO_END)
      following.current = true;

    lastOffset.current = contentOffset.y;
  }

  const { session } = useAppRuntime();

  const { conversation, renderToolCall, retryConnection, restoring, retryRestore } =
    useConversation();

  const { getToken, shoppingToken } = session;

  const messages = (conversation?.messages ?? []).flatMap(toDisplayItems);
  // Once a running reply starts to replay, there is something to show and to stop.
  const opening = threads.resuming || (restoring === "pending" && messages.length === 0);
  // The list never loaded, so launch could not find the last conversation.
  const resumeFailed = threads.error && !threads.threads && messages.length === 0;

  const agent = opening || restoring === "failed" ? undefined : conversation;

  const replayingAlone =
    restoring === "pending" && !messages.some((item) => "role" in item && item.role === "user");

  const parsedState = config.summarySchema.safeParse(conversation?.state);
  const isLoading = agent?.isRunning ?? false;

  const onSend = useCallback(async () => {
    const content = input.trim();

    if (!content || isLoading || restoring || submitting.current || !agent) return;
    // Reserve synchronously: SDK isRunning does not cover the auth refresh.
    submitting.current = true;
    setIsSubmitting(true);
    setSendError(undefined);

    const failure = await sendMessage({
      agent,
      agentId,
      content,
      session: { getToken, shoppingToken },
      isMounted: () => mounted.current,
      // Do not erase a newer draft typed while authentication was pending.
      onAdded: () => {
        following.current = true;
        setDrafts((current) =>
          current[agentId] === input ? { ...current, [agentId]: "" } : current,
        );
      },
    });

    if (failure) setSendError(failure);

    submitting.current = false;
    setIsSubmitting(false);
  }, [input, isLoading, restoring, agent, getToken, shoppingToken, agentId, setDrafts]);

  /** React Native Web ignores submitBehavior, so Enter would only add a line. */
  function submitOnEnter(event: TextInputKeyPressEvent) {
    if (!plainEnterSchema.safeParse(event.nativeEvent).success) return;
    event.preventDefault();
    void onSend();
  }

  const summary = parsedState.success ? config.renderSummary(parsedState.data) : null;

  const buttonDisabled = agent
    ? !isLoading && (!input.trim() || isSubmitting || restoring !== undefined)
    : !retryConnection;

  function retryLaunch() {
    retryConnection?.();

    if (resumeFailed) threads.resume();
  }

  const connectionLabel = retryConnection ? "Retry" : opening ? "Opening…" : "Connecting…";
  const sendLabel = isLoading ? "Stop" : isSubmitting ? "Sending…" : "Send";

  const errorMessage =
    retryConnection && !resumeFailed
      ? "Couldn’t connect to the agent."
      : (sendError ?? deleteError);

  return (
    <ScreenSafeArea style={styles.container}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={[styles.header, { borderTopColor: config.accentColor }]}>
          <View style={styles.headingRow}>
            <View style={styles.heading}>
              <Text selectable accessibilityRole="header" style={styles.title}>
                {config.title}
              </Text>
              {!summary && (
                <Text selectable style={styles.subtitle}>
                  {config.subtitle}
                </Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chat history"
              onPress={onShowHistory}
              style={styles.headerButton}
            >
              <History color="#111" size={22} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New chat"
              onPress={threads.startNew}
              style={styles.headerButton}
            >
              <SquarePen color="#111" size={22} />
            </Pressable>
          </View>
          {summary ? <ScrollView style={styles.summaryScroll}>{summary}</ScrollView> : null}
        </View>

        {opening && !retryConnection ? (
          <View style={styles.notice}>
            <ActivityIndicator />
            <Text style={styles.noticeText}>Opening conversation…</Text>
          </View>
        ) : restoring === "failed" ? (
          <View style={styles.notice}>
            <Text accessibilityRole="alert" style={styles.noticeText}>
              Couldn’t open this conversation. Nothing was deleted.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={retryRestore}
              style={styles.noticeButton}
            >
              <Text style={styles.noticeButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : resumeFailed ? (
          <View style={styles.notice}>
            <Text accessibilityRole="alert" style={styles.noticeText}>
              {threads.error === "offline"
                ? "You seem to be offline, so your last conversation couldn’t be opened."
                : "Your last conversation couldn’t be opened."}{" "}
              You can start a new one here.
            </Text>
            <Pressable accessibilityRole="button" onPress={retryLaunch} style={styles.noticeButton}>
              <Text style={styles.noticeButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            ref={scrollRef}
            style={styles.messageList}
            contentContainerStyle={styles.messageContent}
            onScroll={onScroll}
            onContentSizeChange={() => {
              if (!following.current) return;
              // FlatList's own scrollToEnd uses old item sizes here, so it stops short or moves up.
              // A browser's smooth scroll overrides the wheel, so the user could not leave the end.
              scrollRef.current
                ?.getNativeScrollRef()
                ?.scrollToEnd({ animated: Platform.OS !== "web" });
            }}
            renderItem={({ item: m, index }) => {
              if ("kind" in m) {
                const rendered = renderToolCall({ toolCall: m.toolCall });

                return rendered ? <View style={styles.toolCall}>{rendered}</View> : null;
              }

              return (
                <View
                  style={[
                    styles.bubble,
                    m.role === "user" ? styles.userBubble : styles.agentBubble,
                  ]}
                >
                  {m.role === "user" ? (
                    <Text selectable style={[styles.bubbleText, styles.userText]}>
                      {m.content}
                    </Text>
                  ) : (
                    <NativeMarkdown isStreaming={isLoading && index === messages.length - 1}>
                      {m.content}
                    </NativeMarkdown>
                  )}
                </View>
              );
            }}
            ListHeaderComponent={
              replayingAlone ? (
                <Text style={styles.noticeText}>
                  Still replying. Earlier messages appear when it finishes.
                </Text>
              ) : undefined
            }
            ListFooterComponent={
              isLoading ? <ActivityIndicator style={styles.loading} /> : undefined
            }
          />
        )}

        {errorMessage && (
          <Text selectable accessibilityRole="alert" style={styles.sendError}>
            {errorMessage}
          </Text>
        )}
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={(text) => setDrafts((current) => ({ ...current, [agentId]: text }))}
            accessibilityLabel="Message"
            placeholder={config.placeholder}
            placeholderTextColor="#777"
            onSubmitEditing={onSend}
            onKeyPress={Platform.OS === "web" ? submitOnEnter : undefined}
            returnKeyType="send"
            submitBehavior="submit"
            multiline
          />
          <Pressable
            style={({ pressed }) => [
              styles.sendButton,
              { backgroundColor: buttonDisabled ? "#e5e7eb" : config.accentColor },
              pressed && styles.sendPressed,
            ]}
            onPress={isLoading ? () => agent?.stop() : retryConnection ? retryLaunch : onSend}
            accessibilityRole="button"
            disabled={buttonDisabled}
          >
            <Text style={[styles.sendText, buttonDisabled && styles.sendDisabledText]}>
              {agent ? sendLabel : connectionLabel}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </ScreenSafeArea>
  );
}

export function Field({ label, value }: { label: string; value?: string | number | boolean }) {
  if (value === undefined || value === null || value === "") return null;

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text selectable style={styles.fieldValue}>
        {String(value)}
      </Text>
    </View>
  );
}

export function SummaryCard({ children }: { children: ReactNode }) {
  return <View style={styles.summaryCard}>{children}</View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  fill: { flex: 1, width: "100%", maxWidth: 840, alignSelf: "center" },
  header: {
    maxHeight: "38%",
    borderTopWidth: 4,
    borderBottomWidth: 1,
    borderBottomColor: "#e8e8e8",
    backgroundColor: "#fff",
  },
  headingRow: { flexDirection: "row", alignItems: "flex-start", paddingRight: 6 },
  heading: { flex: 1, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, gap: 4 },
  headerButton: {
    width: 44,
    height: 44,
    marginTop: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  notice: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  noticeText: { color: "#54595f", fontSize: 15, lineHeight: 21, textAlign: "center" },
  noticeButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  noticeButtonText: { color: "#111", fontSize: 15, fontWeight: "600" },
  summaryScroll: { flexGrow: 0, flexShrink: 1 },
  title: { fontSize: 22, fontWeight: "700", color: "#111" },
  subtitle: { fontSize: 15, lineHeight: 21, color: "#54595f" },
  messageList: { flex: 1 },
  messageContent: { paddingHorizontal: 12, paddingVertical: 8 },
  bubble: { marginVertical: 4, padding: 10, borderRadius: 12, maxWidth: "85%" },
  userBubble: { backgroundColor: "#111", alignSelf: "flex-end" },
  agentBubble: { backgroundColor: "#f0f0f0", alignSelf: "flex-start" },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  userText: { color: "#fff" },
  loading: { margin: 12 },
  toolCall: { alignSelf: "stretch", marginVertical: 6 },
  sendError: { color: "#b91c1c", paddingHorizontal: 12, paddingVertical: 8 },
  inputRow: {
    flexDirection: "row",
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: "#eee",
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    backgroundColor: "#f5f5f5",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    color: "#111",
  },
  sendButton: {
    minHeight: 44,
    alignSelf: "flex-end",
    borderRadius: 20,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  sendPressed: { opacity: 0.82 },
  sendDisabledText: { color: "#52575e" },
  sendText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  summaryCard: { paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  field: { gap: 2 },
  fieldLabel: { color: "#54595f", fontSize: 13, fontWeight: "600" },
  fieldValue: { color: "#111", fontSize: 15, lineHeight: 20 },
});
