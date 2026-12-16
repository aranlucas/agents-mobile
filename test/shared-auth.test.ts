import { isNativePrivateUseRedirectUri } from "@better-auth/core/utils/redirect-uri";
import app from "../app.json";
import { expect, it } from "vitest";
import { callback, verifiedSubject } from "../src/session-policy";

it("uses the build scheme and refuses missing or ambiguous schemes", () => {
  expect(callback("preview-app")).toBe("preview-app://auth/sso-callback");
  expect(() => callback(undefined)).toThrow();
  expect(() => callback(["app", "other"])).toThrow();
});

it("requires gateway verification and rejects account changes", () => {
  expect(() => verifiedSubject(false, { sub: "a" })).toThrow();
  expect(() => verifiedSubject(true, {})).toThrow();
  expect(() => verifiedSubject(true, { sub: "b" }, "a")).toThrow();
  expect(verifiedSubject(true, { sub: "a" }, "a")).toBe("a");
});

it("passes the provider's native redirect rule with the Expo scheme", () => {
  const uri = callback(app.expo.scheme);
  expect(uri).toBe(app.expo.scheme + "://auth/sso-callback");
  expect(isNativePrivateUseRedirectUri(new URL(uri))).toBe(true);
  expect(isNativePrivateUseRedirectUri(new URL(app.expo.scheme + "://sso-callback"))).toBe(false);
});
