import { useEffect, useEffectEvent, useReducer, useRef } from "react";
import type { AgentId } from "@/types";
import { newestFirst, threadLabel } from "@/utils/thread-history";
import { UnreachableError, type Thread } from "@/utils/thread-store";
import { useAppRuntime } from "./app-runtime";

type LiveThread = {
  id: string;
  /** Load the stored messages and state. False for a chat started on this device. */
  restore: boolean;
  /** The gateway confirmed the deletion, so stop any reply that is still arriving. */
  deleted: boolean;
};

type State = {
  openId: string;
  /** The open conversation, plus any others whose reply is still arriving. */
  live: LiveThread[];
  /** Launch only: open the newest conversation once the list arrives. */
  resuming: boolean;
  threads: Thread[] | undefined;
  loading: boolean;
  error: "offline" | "failed" | undefined;
  /** Deleted, or being deleted. A failed delete takes its id out, so the row returns in place. */
  removed: ReadonlySet<string>;
  deleteError: string | undefined;
};

type Action =
  | { type: "open"; id: string; restore: boolean }
  | { type: "settled"; id: string }
  | { type: "loading"; resume: boolean }
  | { type: "loaded"; threads: Thread[] }
  | { type: "failed"; error: State["error"] }
  | { type: "remove"; id: string; replacementId: string }
  | { type: "removed"; id: string }
  | { type: "dismissDeleteError" }
  | { type: "removeFailed"; id: string; message: string };

function newThreadId() {
  return `thread_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function initialState(): State {
  const openId = newThreadId();

  return {
    openId,
    live: [{ id: openId, restore: false, deleted: false }],
    resuming: true,
    threads: undefined,
    loading: true,
    error: undefined,
    removed: new Set(),
    deleteError: undefined,
  };
}

function open(state: State, id: string, restore: boolean): State {
  return {
    ...state,
    resuming: false,
    openId: id,
    live: state.live.some((thread) => thread.id === id)
      ? state.live
      : [...state.live, { id, restore, deleted: false }],
  };
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "open":
      return open(state, action.id, action.restore);
    case "settled":
      return action.id === state.openId
        ? state
        : { ...state, live: state.live.filter((thread) => thread.id !== action.id) };
    case "loading":
      return { ...state, loading: true, resuming: state.resuming || action.resume };

    case "loaded": {
      const next = {
        ...state,
        threads: newestFirst(action.threads),
        loading: false,
        error: undefined,
        resuming: false,
      };

      const newest = next.threads.find((thread) => !state.removed.has(thread.id));

      return state.resuming && newest ? open(next, newest.id, true) : next;
    }

    case "failed":
      return { ...state, loading: false, error: action.error, resuming: false };

    case "remove": {
      const next = {
        ...state,
        removed: new Set(state.removed).add(action.id),
        deleteError: undefined,
      };

      return action.id === state.openId ? open(next, action.replacementId, false) : next;
    }

    case "removed":
      return {
        ...state,
        live: state.live.map((thread) =>
          thread.id === action.id ? { ...thread, deleted: true } : thread,
        ),
      };

    case "dismissDeleteError":
      return { ...state, deleteError: undefined };

    // Only "removeFailed" is left.
    default: {
      const removed = new Set(state.removed);
      removed.delete(action.id);

      return { ...state, removed, deleteError: action.message };
    }
  }
}

/**
 * One tab's conversations. The state lives below the account boundary (AccountAgentProvider),
 * so switching accounts discards the list, the open conversation and any pending answer.
 */
export function useThreads(agentId: AgentId) {
  const store = useAppRuntime().threads;
  const [state, dispatch] = useReducer(reduce, undefined, initialState);
  const request = useRef<AbortController>(undefined);

  async function refresh(resume = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    dispatch({ type: "loading", resume });

    try {
      const threads = await store.list(agentId, controller.signal);

      if (!controller.signal.aborted) dispatch({ type: "loaded", threads });
    } catch (error) {
      if (!controller.signal.aborted)
        dispatch({
          type: "failed",
          error: error instanceof UnreachableError ? "offline" : "failed",
        });
    }
  }

  const load = useEffectEvent(() => refresh());
  useEffect(() => {
    void load();

    return () => request.current?.abort();
  }, []);

  async function remove(thread: Thread) {
    dispatch({ type: "remove", id: thread.id, replacementId: newThreadId() });

    try {
      await store.remove(agentId, thread.id);
      dispatch({ type: "removed", id: thread.id });
    } catch {
      dispatch({
        type: "removeFailed",
        id: thread.id,
        message: `Couldn’t delete “${threadLabel(agentId, thread)}”. It’s back in the list. Try again.`,
      });
    }
  }

  return {
    ...state,
    threads: state.threads?.filter((thread) => !state.removed.has(thread.id)),
    refresh: () => void refresh(),
    resume: () => void refresh(true),
    openThread: (id: string) => dispatch({ type: "open", id, restore: true }),
    startNew: () => dispatch({ type: "open", id: newThreadId(), restore: false }),
    settle: (id: string) => dispatch({ type: "settled", id }),
    dismissDeleteError: () => dispatch({ type: "dismissDeleteError" }),
    remove: (thread: Thread) => void remove(thread),
  };
}

export type Threads = ReturnType<typeof useThreads>;
