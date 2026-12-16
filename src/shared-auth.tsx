import { AuthRequest, CodeChallengeMethod } from "expo-auth-session";
import Constants from "expo-constants";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createSession, type Options, type Session } from "./session-client";

export type { TokenCache } from "./session-client";

type AuthState = ReturnType<typeof createSession> & {
  userId: string | null;
  isLoaded: boolean;
  shoppingToken?: string;
  connectShopping: () => Promise<void>;
};

const Context = createContext<AuthState | null>(null);

export function useAuth() {
  const state = useContext(Context);

  if (!state) throw new Error("Missing auth provider.");

  return state;
}

export function AuthProvider({ children, ...options }: Options & { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [store, setStore] = useState<{ token: string; expires: number }>();
  const [loaded, setLoaded] = useState(false);

  const [client] = useState(() =>
    createSession(
      options,
      (next) => {
        if (!next) setStore(undefined);
        setSession(next);
      },
      Constants.expoConfig?.scheme,
      (config) => new AuthRequest({ ...config, codeChallengeMethod: CodeChallengeMethod.S256 }),
      fetch,
    ),
  );

  useEffect(() => {
    void client.getToken().finally(() => setLoaded(true));
  }, [client]);
  useEffect(() => {
    if (!store) return undefined;

    const timer = setTimeout(
      () => setStore(undefined),
      Math.max(0, store.expires - Date.now() - 30000),
    );

    return () => clearTimeout(timer);
  }, [store]);

  const value = useMemo(
    () => ({
      ...client,
      getToken: () => (session?.userId ? client.getToken(session.userId) : Promise.resolve(null)),
      userId: session?.userId ?? null,
      isLoaded: loaded,
      shoppingToken: store?.token,
      connectShopping: async () => setStore(await client.connect()),
    }),
    [client, session, loaded, store?.token],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
