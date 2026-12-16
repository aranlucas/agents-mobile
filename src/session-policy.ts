import { z } from "zod";

const schemeSchema = z.string().regex(/^[a-z][a-z0-9+.-]*$/u);
const identity = z.object({ sub: z.string().trim().min(1) });

export function callback(scheme: string | string[] | undefined) {
  return schemeSchema.parse(scheme) + "://auth/sso-callback";
}

export function verifiedSubject(
  ok: boolean,
  value: Partial<z.infer<typeof identity>>,
  expected?: string,
) {
  const result = identity.safeParse(value);

  if (!ok || !result.success || (expected !== undefined && expected !== result.data.sub))
    throw new Error("Could not verify this account.");

  return result.data.sub;
}
