import { getRandomValues, randomUUID } from "expo-crypto";

export { getRandomValues, randomUUID };

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, "crypto", {
    value: { getRandomValues, randomUUID },
    writable: true,
    configurable: true,
  });
} else {
  if (globalThis.crypto.getRandomValues == null)
    Object.assign(globalThis.crypto, { getRandomValues });

  if (globalThis.crypto.randomUUID == null) Object.assign(globalThis.crypto, { randomUUID });
}
