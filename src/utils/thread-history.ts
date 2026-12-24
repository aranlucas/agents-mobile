import { agentTitles, type AgentId } from "@/types";
import type { Thread } from "./thread-store";

export type ThreadGroup = { title: string; data: Thread[] };

export function threadLabel(agentId: AgentId, thread: Thread) {
  const name = thread.name?.trim();

  if (name) return name;

  return `${agentTitles[agentId]} chat`;
}

/** The gateway sends the Unix epoch for a thread whose last activity it does not know. */
function lastActive(thread: Thread) {
  const time = Date.parse(thread.updatedAt);

  return time > 0 ? time : 0;
}

function midnight(time: number) {
  return new Date(time).setHours(0, 0, 0, 0);
}

/** Calendar days, so 11 PM yesterday is "Yesterday" at 1 AM. Rounding absorbs DST shifts. */
function daysAgo(time: number, now: Date) {
  return Math.round((midnight(now.getTime()) - midnight(time)) / 86_400_000);
}

export function newestFirst(threads: readonly Thread[]) {
  // Hermes in React Native 0.88 has no toSorted: calling it crashes the app on launch.
  // oxlint-disable-next-line unicorn/no-array-sort
  return [...threads].sort((left, right) => lastActive(right) - lastActive(left));
}

/** Groups threads that are already sorted newest first. */
export function groupThreads(threads: readonly Thread[], now: Date) {
  const groups: ThreadGroup[] = [];

  for (const thread of threads) {
    const title = groupTitle(lastActive(thread), now);
    const last = groups.at(-1);

    if (last?.title === title) last.data.push(thread);
    else groups.push({ title, data: [thread] });
  }

  return groups;
}

function groupTitle(time: number, now: Date) {
  if (!time) return "Earlier";
  const days = daysAgo(time, now);

  if (days <= 0) return "Today";

  if (days === 1) return "Yesterday";

  if (days < 7) return "Previous 7 days";

  if (days < 30) return "Previous 30 days";

  return new Date(time).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function activityLabel(thread: Thread, now: Date) {
  const time = lastActive(thread);

  if (!time) return "";

  return daysAgo(time, now) <= 1
    ? new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
