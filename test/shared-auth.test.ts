import { expect, it } from "vitest";
import { callback, verifiedSubject } from "../src/session-policy";

it("uses the build scheme and refuses missing or ambiguous schemes", () => {
  expect(callback("preview-app")).toBe("preview-app://sso-callback");
  expect(() => callback(undefined)).toThrow();
  expect(() => callback(["app", "other"])).toThrow();
});

it("requires gateway verification and rejects account changes", () => {
  expect(() => verifiedSubject(false, { sub: "a" })).toThrow();
  expect(() => verifiedSubject(true, {})).toThrow();
  expect(() => verifiedSubject(true, { sub: "b" }, "a")).toThrow();
  expect(verifiedSubject(true, { sub: "a" }, "a")).toBe("a");
});
