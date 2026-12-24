import { expect, it } from "vitest";
import { groupThreads, newestFirst, threadLabel } from "@/utils/thread-history";

// 1 AM local time, so "yesterday" is only two hours ago.
const now = new Date(2026, 2, 15, 1);

function thread(id: string, updatedAt: Date) {
  return { id, updatedAt: updatedAt.toISOString() };
}

it("groups by calendar day, newest first, with unknown dates last", () => {
  const threads = [
    thread("unknown", new Date(0)),
    thread("last-year", new Date(2025, 10, 3)),
    thread("late-yesterday", new Date(2026, 2, 14, 23)),
    thread("six-days", new Date(2026, 2, 9, 23)),
    thread("just-now", new Date(2026, 2, 15, 0, 59)),
    thread("seven-days", new Date(2026, 2, 8, 1)),
  ];

  const groups = groupThreads(newestFirst(threads), now);
  expect(groups.map(({ data }) => data.map(({ id }) => id))).toEqual([
    ["just-now"],
    ["late-yesterday"],
    ["six-days"],
    ["seven-days"],
    ["last-year"],
    ["unknown"],
  ]);
  expect(groups.slice(0, 4).map(({ title }) => title)).toEqual([
    "Today",
    "Yesterday",
    "Previous 7 days",
    "Previous 30 days",
  ]);
  expect(groups[4]?.title).toContain("2025");
  expect(groups[5]?.title).toBe("Earlier");
});

it("labels a thread without a usable name after its tab", () => {
  const named = { ...thread("a", now), name: " Plan Kyoto " };
  expect(threadLabel("travel", named)).toBe("Plan Kyoto");
  expect(threadLabel("grocery", { ...named, name: null })).toBe("Grocery chat");
  expect(threadLabel("wellness", { ...named, name: "  " })).toBe("Wellness chat");
});
