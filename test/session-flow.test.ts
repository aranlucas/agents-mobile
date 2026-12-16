import { afterEach, expect, it, vi } from "vitest";
import { createSession } from "../src/session-client";

const fixture = { state: "state", issuer: "https://auth.aranlucas.workers.dev/api/auth" };

const start: Parameters<typeof createSession>[3] = (config) => {
  expect(config).toMatchObject({
    usePKCE: true,
    codeChallengeMethod: "S256",
    redirectUri: "fixture://auth/sso-callback",
  });

  return {
    state: "state",
    codeVerifier: "test-verifier",
    promptAsync: async (discovery) => {
      expect(discovery).toEqual({
        authorizationEndpoint: "https://auth.aranlucas.workers.dev/api/auth/oauth2/authorize",
      });

      return {
        type: "success",
        error: null,
        errorCode: null,
        authentication: null,
        params: { code: "test-code", state: fixture.state, iss: fixture.issuer },
        url: "fixture://auth/sso-callback?code=test-code",
      };
    },
  };
};

const options = { clientId: "fixture", runtimeUrl: "https://gateway.test" };

afterEach(() => {
  fixture.state = "state";
  fixture.issuer = "https://auth.aranlucas.workers.dev/api/auth";
});

it("rejects mismatched state or issuer before exchange", async () => {
  const transport = vi.fn();

  const client = createSession(options, vi.fn(), "fixture", start, transport);
  fixture.state = "wrong";
  await expect(client.signIn()).rejects.toThrow();
  fixture.state = "state";
  fixture.issuer = "https://other.test";
  await expect(client.signIn()).rejects.toThrow();
  expect(transport).not.toHaveBeenCalled();
});

it("exchanges the PKCE code through Better Auth and verifies the bearer before storing a session", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ access_token: "access", refresh_token: "refresh", expires_in: 900 }),
    )
    .mockResolvedValueOnce(Response.json({ sub: "owner" }));

  const update = vi.fn();
  const saveToken = vi.fn();

  const client = createSession(
    { ...options, tokenCache: { saveToken, getToken: async () => null } },
    update,
    "fixture",
    start,
    transport,
  );

  await client.signIn();
  expect(String(transport.mock.calls[0]?.[0])).toBe(
    "https://auth.aranlucas.workers.dev/api/auth/oauth2/token",
  );
  expect(Object.fromEntries(new URLSearchParams(transport.mock.calls[0]?.[1].body))).toEqual({
    grant_type: "authorization_code",
    client_id: "fixture",
    resource: options.runtimeUrl,
    code: "test-code",
    code_verifier: "test-verifier",
    redirect_uri: "fixture://auth/sso-callback",
  });
  expect(transport.mock.calls[1]?.[0]).toBe("https://gateway.test/session");
  expect(transport.mock.calls[1]?.[1].headers.get("Authorization")).toBe("Bearer access");
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ userId: "owner" }));
  expect(saveToken).toHaveBeenCalledWith(expect.any(String), "refresh");
  await client.signOut();
  expect(saveToken).toHaveBeenLastCalledWith(expect.any(String), "");
  expect(await client.getToken()).toBeNull();
});

it("serializes refresh rotation and refuses stale account callbacks", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ access_token: "fresh", refresh_token: "rotated", expires_in: 900 }),
    )
    .mockResolvedValueOnce(Response.json({ sub: "owner" }));

  const saveToken = vi.fn();

  const client = createSession(
    { ...options, tokenCache: { saveToken, getToken: async () => "stored" } },
    vi.fn(),
    "fixture",
    start,
    transport,
  );

  expect(await Promise.all([client.getToken(), client.getToken()])).toEqual(["fresh", "fresh"]);
  expect(transport).toHaveBeenCalledTimes(2);
  expect(new URLSearchParams(transport.mock.calls[0]?.[1].body).get("refresh_token")).toBe(
    "stored",
  );
  expect(saveToken).toHaveBeenCalledWith(expect.any(String), "rotated");
  expect(await client.getToken("another")).toBeNull();
});

it("never accepts shopping consent from a different account", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ access_token: "gateway", expires_in: 900 }))
    .mockResolvedValueOnce(Response.json({ sub: "owner" }))
    .mockResolvedValueOnce(Response.json({ access_token: "shopping", expires_in: 900 }))
    .mockResolvedValueOnce(Response.json({ sub: "different" }));

  const client = createSession(options, vi.fn(), "fixture", start, transport);
  await client.signIn();
  await expect(client.connect()).rejects.toThrow();
  expect(transport.mock.calls[3]?.[1].headers.get("X-Kroger-Access-Token")).toBe("shopping");
});

it("retains credentials offline and persists rotation before gateway retry", async () => {
  const grant = () =>
    Response.json({ access_token: "fresh", refresh_token: "rotated", expires_in: 900 });

  const transport = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(grant())
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(grant())
    .mockResolvedValueOnce(Response.json({ sub: "owner" }));

  const saveToken = vi.fn();
  const update = vi.fn();

  const client = createSession(
    { ...options, tokenCache: { saveToken, getToken: async () => "stored" } },
    update,
    "fixture",
    start,
    transport,
  );

  await expect(client.getToken()).rejects.toThrow();
  expect(saveToken).not.toHaveBeenCalled();
  await expect(client.getToken()).rejects.toThrow();
  expect(update).not.toHaveBeenCalled();
  expect(saveToken).toHaveBeenCalledWith(expect.any(String), "rotated");
  expect(await client.getToken()).toBe("fresh");
  expect(new URLSearchParams(transport.mock.calls[3]?.[1].body).get("refresh_token")).toBe(
    "rotated",
  );
});

it("clears stored credentials on invalid_grant", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "invalid_grant" }, { status: 400 }));

  const saveToken = vi.fn();
  const update = vi.fn();

  const client = createSession(
    { ...options, tokenCache: { saveToken, getToken: async () => "expired" } },
    update,
    "fixture",
    start,
    transport,
  );

  expect(await client.getToken()).toBeNull();
  expect(saveToken).toHaveBeenCalledWith(expect.any(String), "");
  expect(update).toHaveBeenCalledWith(null);
});
