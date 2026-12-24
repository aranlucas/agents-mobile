import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import { transformWithOxc } from "vite";

export default defineConfig({
  plugins: [
    {
      name: "native-markdown-jsx",
      enforce: "pre",
      transform(code, id) {
        if (!id.includes("/react-native-markdown-display/") || !id.split("?")[0]?.endsWith(".js"))
          return null;

        return transformWithOxc(code, id, { lang: "jsx", jsx: { runtime: "automatic" } });
      },
    },
  ],
  resolve: {
    tsconfigPaths: true,
    alias: [
      {
        find: "react-native",
        replacement: resolve(import.meta.dirname, "./test/react-native-stub.ts"),
      },
      {
        find: "react-native-safe-area-context",
        replacement: resolve(import.meta.dirname, "./test/safe-area-context-stub.ts"),
      },
      {
        find: /^lucide-react-native\/icons\/.+/,
        replacement: resolve(import.meta.dirname, "./test/lucide-icon-stub.ts"),
      },
    ],
  },
  test: {
    // Convert the installed CJS FitImage package to ESM so its React Native
    // imports use the same Node host adapter as the rest of the renderer.
    deps: {
      optimizer: {
        ssr: { enabled: true, include: ["react-native-markdown-display > react-native-fit-image"] },
      },
    },
    server: {
      // Keep the SDK provider and hooks in the same React context and let
      // Vite handle the SDK's named imports from the CJS encoding polyfill.
      deps: {
        inline: [
          /@copilotkit\/react-native/,
          /@copilotkit\/react-core/,
          "react-native-markdown-display",
        ],
      },
    },
    environment: "node",
    testTimeout: 30_000,
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
