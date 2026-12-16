import { describe, expect, it, vi } from "vitest";
import { runWithCurrentToken } from "@/utils/copilotkit-auth";

describe("runWithCurrentToken", () => {
  it("refreshes shared auth auth before starting every agent run", async () => {
    const calls: string[] = [];

    const setHeaders = vi.fn((headers: Record<string, string | null | undefined>) => {
      calls.push(`headers:${headers.Authorization}`);
    });

    const getToken = vi.fn(async () => {
      calls.push("token");

      return "fresh-session-jwt";
    });

    const run = vi.fn(async () => {
      calls.push("run");

      return "complete";
    });

    const result = await runWithCurrentToken({
      copilotkit: {
        headers: { "x-client-version": "1" },
        setHeaders,
      },
      getToken,
      userId: "user_123",
      run,
    });

    expect(result).toBe("complete");
    expect(setHeaders).toHaveBeenCalledWith({
      "x-client-version": "1",
      Authorization: "Bearer fresh-session-jwt",
    });
    expect(calls).toEqual(["token", "headers:Bearer fresh-session-jwt", "run"]);
  });

  it("clears stale identity headers when shared auth has no active token", async () => {
    const setHeaders = vi.fn();
    const run = vi.fn(async () => undefined);

    await expect(
      runWithCurrentToken({
        copilotkit: {
          headers: {
            Authorization: "Bearer expired",
            "x-client-version": "1",
          },
          setHeaders,
        },
        getToken: async () => null,
        userId: null,
        run,
      }),
    ).rejects.toThrow(/signed out/);

    expect(setHeaders).toHaveBeenCalledWith({
      Authorization: undefined,
      "x-client-version": "1",
    });
    expect(run).not.toHaveBeenCalled();
  });
});
