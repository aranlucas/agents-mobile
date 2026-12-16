export class SignedOutError extends Error {}

type CopilotKitHeaderTransport = {
  readonly headers: Record<string, string>;
  setHeaders(headers: Record<string, string | null | undefined>): void;
};

type RunWithCurrentTokenOptions<TResult> = {
  copilotkit: CopilotKitHeaderTransport;
  getToken: () => Promise<string | null>;
  shoppingToken?: string;
  userId: string | null | undefined;
  run: () => Promise<TResult>;
};

/** Refresh shared authentication immediately before a CopilotKit run reaches the transport. */
export async function runWithCurrentToken<TResult>({
  copilotkit,
  getToken,
  userId,
  shoppingToken,
  run,
}: RunWithCurrentTokenOptions<TResult>): Promise<TResult> {
  const token = userId ? await getToken() : null;

  copilotkit.setHeaders({
    ...copilotkit.headers,
    "X-Kroger-Access-Token": token ? shoppingToken : undefined,
    Authorization: token ? `Bearer ${token}` : undefined,
  });

  if (!token) throw new SignedOutError("You’re signed out. Sign in to send your message.");

  return run();
}
