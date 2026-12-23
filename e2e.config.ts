import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";
import { mobile } from "@e2e-dev/mobile";

export default {
  tests: "e2e/**/*.e2e.ts",
  targets: [
    {
      name: "web",
      engine: web(),
      app: {
        url: "http://127.0.0.1:0",
        command: {
          executable: "expo",
          env: { AUDIT_E2E: "1", EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1" },
          args: ["serve", "--port", "{port}"],
        },
      },
    },
    {
      name: "android",
      engine: mobile({ platform: "android" }),
      app: { bundleId: "dev.agents.mobile.audit" },
    },
  ],
  workers: 1,
} satisfies E2EConfig;
