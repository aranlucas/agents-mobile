import { z } from "zod";
import type { AgentId } from "@/types";

const threadSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish(),
  updatedAt: z.string(),
});

const listSchema = z.object({ threads: z.array(threadSchema) });

export type Thread = z.infer<typeof threadSchema>;

/** Lists and deletes the signed-in account's stored conversations. */
export type ThreadStore = {
  list(agentId: AgentId, signal: AbortSignal): Promise<Thread[]>;
  remove(agentId: AgentId, threadId: string): Promise<void>;
};

/** The gateway never answered, as opposed to answering with an error. */
export class UnreachableError extends Error {}

const TIMEOUT_MS = 20_000;

/**
 * Client for the gateway's GET /threads and DELETE /threads/{id}.
 *
 * The SDK's useThreads does not fit: it refuses to delete while the gateway reports
 * `mutations: false`, and it empties its list whenever the access token changes.
 */
export function createThreadStore({
  runtimeUrl,
  getToken,
}: {
  runtimeUrl: string;
  getToken: () => Promise<string | null>;
}): ThreadStore {
  async function request(path: string, init: RequestInit, signal?: AbortSignal) {
    let token: string | null;

    try {
      token = await getToken();
    } catch {
      throw new UnreachableError();
    }

    if (!token) throw new Error("Signed out");
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);

    if (signal?.aborted) abort();
    signal?.addEventListener("abort", abort);

    try {
      const response = await fetch(runtimeUrl + path, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        signal: controller.signal,
      }).catch(() => {
        throw new UnreachableError();
      });

      if (!response.ok) throw new Error(`Threads request failed with ${response.status}`);

      return await response.json();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }

  return {
    async list(agentId, signal) {
      const body = await request(
        `/threads?agentId=${encodeURIComponent(agentId)}`,
        { method: "GET" },
        signal,
      );

      return listSchema.parse(body).threads;
    },
    async remove(agentId, threadId) {
      await request(`/threads/${encodeURIComponent(threadId)}`, {
        method: "DELETE",
        body: JSON.stringify({ agentId }),
      });
    },
  };
}
