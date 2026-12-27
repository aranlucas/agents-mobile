/**
 * Returns the CopilotKit runtime base URL (e.g. https://example.com/api/copilotkit) without
 * surrounding whitespace or trailing slashes, or undefined if not configured. app.config.js
 * resolves EXPO_PUBLIC_COPILOTKIT_RUNTIME_URL into `extra`, which is the value passed here.
 * Use the result as the `runtimeUrl` for `CopilotKitProvider`.
 */
export function getCopilotKitRuntimeBaseUrl(configured: string | undefined): string | undefined {
  const url = configured?.trim().replace(/\/+$/, "");

  if (!url) return undefined;

  return url;
}
