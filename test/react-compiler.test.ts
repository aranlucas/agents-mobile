import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const requirePackage = createRequire(import.meta.url);

it("lets React Compiler memoize the chat screen", () => {
  // Use the compiler Expo builds the app with.
  const requireExpo = createRequire(requirePackage.resolve("expo/package.json"));
  const requirePreset = createRequire(requireExpo.resolve("babel-preset-expo/package.json"));
  const compiler = requirePreset.resolve("babel-plugin-react-compiler");

  // In app builds the compiler skips code it cannot handle without a word. Here it throws the reason.
  const result = requirePackage("@babel/core").transformFileSync(
    resolve(import.meta.dirname, "../src/components/agent-screen.tsx"),
    {
      babelrc: false,
      configFile: false,
      parserOpts: { plugins: ["typescript", "jsx"] },
      plugins: [[compiler, { panicThreshold: "all_errors" }]],
    },
  );

  expect(result.code).toContain("react/compiler-runtime");
});
