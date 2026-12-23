const { getDefaultConfig } = require("expo/metro-config");

const path = require("node:path");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

const innerResolveRequest = config.resolver?.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (process.env.AUDIT_E2E === "1" && moduleName === "@/runtime/production") {
    return { type: "sourceFile", filePath: path.resolve(__dirname, "e2e/runtime.tsx") };
  }

  if (moduleName === "crypto" || moduleName === "node:crypto") {
    return {
      type: "sourceFile",
      filePath: path.resolve(__dirname, "src/shims/node-crypto.ts"),
    };
  }

  if (innerResolveRequest) {
    return innerResolveRequest(context, moduleName, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
