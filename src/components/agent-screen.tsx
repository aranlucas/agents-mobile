import { z } from "zod";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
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
} from "react-native";
import { ScreenSafeArea } from "@/components/screen-safe-area";
import { useAgentDrafts, useAppRuntime, useConversation } from "@/runtime/app-runtime";
import type { ToolCall, useAgent } from "@copilotkit/react-native/headless";
import { NativeMarkdown, type NativeMarkdownStyle } from "@/native-markdown";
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
  initialState: TState;
};

type DisplayMessage = { id: string; role: "user" | "assistant"; content: string };

type DisplayToolCall = {
  id: string;
  kind: "tool-call";
  toolCall: ToolCall;
};

type DisplayItem = DisplayMessage | DisplayToolCall;

type AgentMessage = NonNullable<ReturnType<typeof useAgent>["agent"]>["messages"][number];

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

export function AgentScreen<TState extends AgentState>(props: Props<TState>) {
  const { ConversationProvider } = useAppRuntime();

  return (
    <ConversationProvider agentId={props.config.id}>
      <AgentScreenContent {...props} />
    </ConversationProvider>
  );
}

function AgentScreenContent<TState extends AgentState>({ config, initialState }: Props<TState>) {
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

  const { session } = useAppRuntime();
  const { conversation: agent, renderToolCall, retryConnection } = useConversation();
  const { getToken, userId, shoppingToken } = session;

  const messages = (agent?.messages ?? []).flatMap(toDisplayItems);

  const parsedState = config.summarySchema.safeParse(agent?.state ?? initialState);
  const state = parsedState.success ? parsedState.data : initialState;
  const isLoading = agent?.isRunning ?? false;

  const onSend = useCallback(async () => {
    const content = input.trim();

    if (!content || isLoading || submitting.current || !agent) return;
    // Reserve synchronously: SDK isRunning does not cover the auth refresh.
    submitting.current = true;
    setIsSubmitting(true);
    setSendError(undefined);
    let added = false;

    try {
      await runWithCurrentToken({
        copilotkit: agent,
        getToken: async () => {
          const token = await getToken();

          if (!mounted.current) throw new Error("Conversation closed during authentication");

          return token;
        },
        userId,
        shoppingToken: agentId === "grocery" || agentId === "wellness" ? shoppingToken : undefined,
        run: () => {
          if (!mounted.current) return Promise.resolve();

          agent.addMessage({
            id: `user_${Date.now()}_${Math.random().toString(36).slice(2)}`,
            role: "user",
            content,
          });
          added = true;
          // Do not erase a newer draft typed while authentication was pending.
          setDrafts((current) =>
            current[agentId] === input ? { ...current, [agentId]: "" } : current,
          );

          return agent.run();
        },
      });
    } catch (error) {
      setSendError(
        error instanceof SignedOutError
          ? error.message
          : added
            ? "Your message is in the conversation, but the reply could not be confirmed. Check the conversation before sending it again."
            : "Your message was not sent. Check your connection and sign-in, then try again.",
      );
    }

    submitting.current = false;
    setIsSubmitting(false);
  }, [input, isLoading, agent, getToken, userId, shoppingToken, agentId, setDrafts]);

  const summary = config.renderSummary(state);
  const buttonDisabled = agent ? !isLoading && (!input.trim() || isSubmitting) : !retryConnection;
  const connectionLabel = retryConnection ? "Retry" : "Connecting…";
  const sendLabel = isLoading ? "Stop" : isSubmitting ? "Sending…" : "Send";
  const errorMessage = retryConnection ? "Couldn’t connect to the agent." : sendError;

  return (
    <ScreenSafeArea style={styles.container}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={[styles.header, { borderTopColor: config.accentColor }]}>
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
          {summary ? <ScrollView style={styles.summaryScroll}>{summary}</ScrollView> : null}
        </View>

        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          ref={scrollRef}
          style={styles.messageList}
          contentContainerStyle={styles.messageContent}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          renderItem={({ item: m, index }) => {
            if ("kind" in m) {
              const rendered = renderToolCall({ toolCall: m.toolCall });

              return rendered ? <View style={styles.toolCall}>{rendered}</View> : null;
            }

            return (
              <View
                style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.agentBubble]}
              >
                {m.role === "user" ? (
                  <Text selectable style={[styles.bubbleText, styles.userText]}>
                    {m.content}
                  </Text>
                ) : (
                  <NativeMarkdown
                    isStreaming={isLoading && index === messages.length - 1}
                    style={markdownStyle}
                  >
                    {m.content}
                  </NativeMarkdown>
                )}
              </View>
            );
          }}
          ListFooterComponent={isLoading ? <ActivityIndicator style={styles.loading} /> : undefined}
        />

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
            onPress={isLoading ? () => agent?.stop() : (retryConnection ?? onSend)}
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
  heading: { paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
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

const markdownStyle: NativeMarkdownStyle = {
  body: { color: "#111", fontSize: 14, lineHeight: 20 },
  table: { borderColor: "#d8d8d8" },
  thead: { backgroundColor: "#e4e4e4" },
  tr: { borderColor: "#d8d8d8" },
  code_inline: { backgroundColor: "#e4e4e4", borderColor: "#d8d8d8" },
  code_block: { backgroundColor: "#e4e4e4", borderColor: "#d8d8d8" },
  fence: { backgroundColor: "#e4e4e4", borderColor: "#d8d8d8" },
};
