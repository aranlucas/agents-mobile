import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Trash2 from "lucide-react-native/icons/trash-2";
import { ScreenSafeArea } from "@/components/screen-safe-area";
import { TopInsetHandled } from "@/components/top-inset";
import type { Threads } from "@/runtime/use-threads";
import { agentTitles, type AgentId } from "@/types";
import { activityLabel, groupThreads, threadLabel } from "@/utils/thread-history";
import type { Thread } from "@/utils/thread-store";

type Props = {
  agentId: AgentId;
  accentColor: string;
  threads: Threads;
  visible: boolean;
  onClose: () => void;
};

export function ChatHistory({ visible, onClose, ...props }: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <TopInsetHandled value={false}>
        <ScreenSafeArea style={styles.container}>
          <HistoryContent {...props} onClose={onClose} />
        </ScreenSafeArea>
      </TopInsetHandled>
    </Modal>
  );
}

function HistoryContent({ agentId, accentColor, threads, onClose }: Omit<Props, "visible">) {
  const [confirming, setConfirming] = useState<string>();
  // Mounted each time the list opens, so this is when it was opened.
  const [now] = useState(() => new Date());
  const list = threads.threads;

  function startNew() {
    threads.startNew();
    onClose();
  }

  return (
    <View style={styles.fill}>
      <View style={[styles.header, { borderTopColor: accentColor }]}>
        <Text accessibilityRole="header" style={styles.title}>
          {agentTitles[agentId]} chats
        </Text>
        <TextButton label="New chat" onPress={startNew} />
        <TextButton label="Close" onPress={onClose} />
      </View>

      {threads.deleteError ? (
        <Text accessibilityRole="alert" style={styles.alert}>
          {threads.deleteError}
        </Text>
      ) : null}
      {list && threads.error ? (
        <View style={styles.banner}>
          <Text accessibilityRole="alert" style={styles.bannerText}>
            {threads.error === "offline"
              ? "You seem to be offline. This is the last list that loaded."
              : "Couldn’t refresh. This is the last list that loaded."}
          </Text>
          <TextButton label="Try again" onPress={threads.refresh} />
        </View>
      ) : null}

      {list?.length ? (
        <SectionList
          sections={groupThreads(list, now)}
          keyExtractor={(thread) => thread.id}
          contentContainerStyle={styles.listContent}
          stickySectionHeadersEnabled={false}
          refreshing={threads.loading}
          onRefresh={threads.refresh}
          renderSectionHeader={({ section }) => (
            <Text accessibilityRole="header" style={styles.groupTitle}>
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <ThreadRow
              label={threadLabel(agentId, item)}
              detail={threadDetail(item, threads, now)}
              confirming={confirming === item.id}
              onOpen={() => {
                threads.openThread(item.id);
                onClose();
              }}
              onAskDelete={() => setConfirming(item.id)}
              onCancel={() => setConfirming(undefined)}
              onDelete={() => {
                setConfirming(undefined);
                threads.remove(item);
              }}
            />
          )}
        />
      ) : (
        <EmptyHistory agentId={agentId} threads={threads} onStart={startNew} />
      )}
    </View>
  );
}

function threadDetail(thread: Thread, threads: Threads, now: Date) {
  const isOpen = thread.id === threads.openId;
  const isReplying = !isOpen && threads.live.some(({ id }) => id === thread.id);

  return [activityLabel(thread, now), isOpen && "Open now", isReplying && "Replying…"]
    .filter(Boolean)
    .join(" · ");
}

function EmptyHistory({
  agentId,
  threads,
  onStart,
}: {
  agentId: AgentId;
  threads: Threads;
  onStart: () => void;
}) {
  if (threads.loading && !threads.threads)
    return (
      <View style={styles.state}>
        <ActivityIndicator />
        <Text style={styles.stateText}>Loading your chats…</Text>
      </View>
    );

  if (threads.error && !threads.threads)
    return (
      <View style={styles.state}>
        <Text accessibilityRole="alert" style={styles.stateTitle}>
          {threads.error === "offline" ? "You seem to be offline" : "Couldn’t load your chats"}
        </Text>
        <Text style={styles.stateText}>
          {threads.error === "offline"
            ? "Your chats are safe. Check your connection, then try again."
            : "Your chats are safe. Something went wrong on our side."}
        </Text>
        <TextButton label="Try again" onPress={threads.refresh} />
      </View>
    );

  return (
    <View style={styles.state}>
      <Text style={styles.stateTitle}>No chats yet</Text>
      <Text style={styles.stateText}>
        Your {agentId} chats appear here after you send a message.
      </Text>
      <TextButton label="Start a chat" onPress={onStart} />
    </View>
  );
}

function ThreadRow({
  label,
  detail,
  confirming,
  onOpen,
  onAskDelete,
  onCancel,
  onDelete,
}: {
  label: string;
  detail: string;
  confirming: boolean;
  onOpen: () => void;
  onAskDelete: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  // Confirm in the row: Alert.alert does nothing on web.
  if (confirming)
    return (
      <View style={styles.confirm}>
        <Text accessibilityRole="alert" style={styles.rowTitle}>
          Delete “{label}”? You can’t undo this.
        </Text>
        <View style={styles.confirmActions}>
          <TextButton label="Cancel" onPress={onCancel} />
          <TextButton label="Delete chat" onPress={onDelete} destructive />
        </View>
      </View>
    );

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${label}`}
        onPress={onOpen}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
      >
        <Text numberOfLines={2} style={styles.rowTitle}>
          {label}
        </Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${label}`}
        onPress={onAskDelete}
        style={styles.rowDelete}
      >
        <Trash2 color="#54595f" size={20} />
      </Pressable>
    </View>
  );
}

function TextButton({
  label,
  onPress,
  destructive = false,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.textButton}>
      <Text style={[styles.textButtonLabel, destructive && styles.destructive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  fill: { flex: 1, width: "100%", maxWidth: 840, alignSelf: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 4,
    borderBottomWidth: 1,
    borderBottomColor: "#e8e8e8",
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 6,
  },
  title: { flex: 1, fontSize: 22, fontWeight: "700", color: "#111" },
  alert: { color: "#b91c1c", paddingHorizontal: 16, paddingVertical: 10 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f5f5f5",
    paddingLeft: 16,
    paddingRight: 4,
  },
  bannerText: { flex: 1, color: "#54595f", fontSize: 14, lineHeight: 20, paddingVertical: 8 },
  listContent: { paddingBottom: 40 },
  groupTitle: {
    color: "#54595f",
    fontSize: 13,
    fontWeight: "600",
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 4,
  },
  row: { flexDirection: "row", alignItems: "center" },
  rowMain: {
    flex: 1,
    minHeight: 56,
    justifyContent: "center",
    gap: 2,
    paddingLeft: 16,
    paddingVertical: 8,
  },
  pressed: { backgroundColor: "#f5f5f5" },
  rowTitle: { color: "#111", fontSize: 15, lineHeight: 20 },
  rowDetail: { color: "#54595f", fontSize: 13 },
  rowDelete: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  confirm: { backgroundColor: "#f5f5f5", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  confirmActions: { flexDirection: "row", justifyContent: "flex-end" },
  state: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
  stateTitle: { color: "#111", fontSize: 17, fontWeight: "600", textAlign: "center" },
  stateText: { color: "#54595f", fontSize: 15, lineHeight: 21, textAlign: "center" },
  textButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  textButtonLabel: { color: "#111", fontSize: 15, fontWeight: "600" },
  destructive: { color: "#b91c1c" },
});
