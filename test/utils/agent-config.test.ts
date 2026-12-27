import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { getCopilotKitRuntimeBaseUrl } from "@/utils/agent-config-core";

describe("getCopilotKitRuntimeBaseUrl", () => {
  it("normalizes the configured runtime", () => {
    assert.equal(
      getCopilotKitRuntimeBaseUrl(" https://app.example.com/api/copilotkit/ "),
      "https://app.example.com/api/copilotkit",
    );
  });

  it("reports a blank or missing runtime as not configured", () => {
    assert.equal(getCopilotKitRuntimeBaseUrl("  "), undefined);
    assert.equal(getCopilotKitRuntimeBaseUrl(undefined), undefined);
  });
});
