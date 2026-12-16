import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/client";
import type { AuthRequest, AuthRequestConfig } from "expo-auth-session";
import { callback, verifiedSubject } from "./session-policy";

const issuer = "https://auth.aranlucas.workers.dev/api/auth";
const shopping = "https://ai-meal-planner-mcp.aranlucas.workers.dev/mcp";

export type TokenCache = {
  getToken(key: string): Promise<string | null>;
  saveToken(key: string, value: string): Promise<void>;
};

class InvalidGrant extends Error {}

type Grant = { access_token: string; expires_in: number; refresh_token?: string };

export type Session = { userId: string; token: string; expires: number };

export type Options = { clientId: string; runtimeUrl: string; tokenCache?: TokenCache };

export function createSession(
  { clientId, runtimeUrl, tokenCache }: Options,
  update: (value: Session | null) => void,
  scheme: string | string[] | undefined,
  start: (
    options: Omit<AuthRequestConfig, "codeChallengeMethod"> & { codeChallengeMethod: "S256" },
  ) => Pick<AuthRequest, "promptAsync" | "state" | "codeVerifier">,
  transport: typeof fetch,
) {
  const auth = createAuthClient({
    baseURL: issuer,
    fetchOptions: { redirect: "error", retry: 0, customFetchImpl: transport },
    plugins: [oauthProviderClient()],
  });

  const resource = runtimeUrl.replace(/\/+$/u, "");

  if (!clientId.trim() || !resource.startsWith("https://"))
    throw new Error("Configure the shared auth client ID and HTTPS gateway.");
  const redirectUri = callback(scheme);
  const key = "sidequest." + encodeURIComponent(clientId + "." + resource).replaceAll("%", "_");
  let current: Session | null = null;
  let refreshToken = "";
  let pending: Promise<string | null> | undefined;
  let generation = 0;

  async function exchange(target: string, params: Record<string, string>) {
    const { data, error } = await auth.$fetch<Grant>("/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, resource: target, ...params }).toString(),
    });

    if (error?.status === 400 && "error" in error && error.error === "invalid_grant")
      throw new InvalidGrant();

    if (error || !data?.access_token || !(data.expires_in > 0))
      throw new Error("Please sign in again.");

    return data;
  }

  async function authorize(target: string, scopes: string[]) {
    const request = start({
      clientId,
      redirectUri,
      scopes,
      usePKCE: true,
      codeChallengeMethod: "S256",
      extraParams: { resource: target },
    });

    const result = await request.promptAsync({
      authorizationEndpoint: issuer + "/oauth2/authorize",
    });

    if (
      result.type !== "success" ||
      result.params.state !== request.state ||
      !result.params.code ||
      !request.codeVerifier ||
      result.url.split("?")[0] !== redirectUri ||
      (result.params.iss && result.params.iss !== issuer)
    )
      throw new Error("Authorization was not completed.");

    return exchange(target, {
      grant_type: "authorization_code",
      code: result.params.code,
      code_verifier: request.codeVerifier,
      redirect_uri: redirectUri,
    });
  }

  async function verify(token: string, expected?: string, storeToken?: string) {
    const headers = new Headers({ Authorization: "Bearer " + token });

    if (storeToken) headers.set("X-Kroger-Access-Token", storeToken);
    const response = await transport(resource + "/session", { redirect: "error", headers });

    return verifiedSubject(response.ok, await response.json(), expected);
  }

  async function save(grant: Grant, version: number, rotating: boolean, expected?: string) {
    if (version !== generation) return null;

    // Rotation invalidates the old credential even when the gateway is offline.
    if (rotating && grant.refresh_token) {
      refreshToken = grant.refresh_token;
      await tokenCache?.saveToken(key, refreshToken);
    }

    const userId = await verify(grant.access_token, expected);

    if (version !== generation) return null;

    if (!rotating) {
      refreshToken = grant.refresh_token ?? "";
      await tokenCache?.saveToken(key, refreshToken);

      if (version !== generation) return null;
    }

    current = { userId, token: grant.access_token, expires: Date.now() + grant.expires_in * 1000 };
    update(current);

    return current.token;
  }

  async function signOut() {
    generation++;
    refreshToken = "";
    current = null;
    update(null);
    await tokenCache?.saveToken(key, "");
  }

  async function refresh() {
    const version = generation;

    try {
      if (!refreshToken) refreshToken = (await tokenCache?.getToken(key)) ?? "";

      if (!refreshToken || version !== generation) return null;

      return await save(
        await exchange(resource, { grant_type: "refresh_token", refresh_token: refreshToken }),
        version,
        true,
        current?.userId,
      );
    } catch (error) {
      if (version !== generation) return null;

      if (!(error instanceof InvalidGrant)) throw error;
      await signOut();

      return null;
    }
  }

  async function getToken(expected?: string) {
    if (expected !== undefined && current?.userId !== expected) return null;

    if (current && current.expires > Date.now() + 30000) return current.token;
    pending ??= refresh().finally(() => {
      pending = undefined;
    });

    return pending;
  }

  async function signIn() {
    const version = ++generation;
    await save(await authorize(resource, ["agents:access", "offline_access"]), version, false);
  }

  async function connect() {
    const owner = current?.userId;
    const version = generation;

    if (!owner) throw new Error("Sign in first.");
    const grant = await authorize(shopping, ["mcp:tools"]);
    const token = await getToken();

    if (!token) throw new Error("Please sign in again.");
    await verify(token, owner, grant.access_token);

    if (version !== generation) throw new Error("Account changed.");

    return { token: grant.access_token, expires: Date.now() + grant.expires_in * 1000 };
  }

  return { getToken, signIn, signOut, connect };
}
