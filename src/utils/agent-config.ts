import { z } from "zod";
import Constants from "expo-constants";
import { getCopilotKitRuntimeBaseUrl } from "./agent-config-core";

const extra = Constants.expoConfig?.extra ?? {};

const configuredUrl = z.string().optional().catch(undefined).parse(extra.copilotKitRuntimeUrl);

export function getCopilotKitRuntimeUrl(): string {
  const runtimeUrl = getCopilotKitRuntimeBaseUrl(configuredUrl);

  if (!runtimeUrl) {
    throw new Error("EXPO_PUBLIC_COPILOTKIT_RUNTIME_URL is required");
  }

  return runtimeUrl;
}
