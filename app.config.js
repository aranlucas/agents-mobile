function envOrFallback(name, fallback) {
  // oxlint-disable-next-line typescript/prefer-nullish-coalescing
  return process.env[name] || fallback || "";
}

function shouldUseStaticWebOutputForNativeBuild() {
  return ["android", "ios"].includes(process.env.EAS_BUILD_PLATFORM);
}

module.exports = ({ config }) => {
  return {
    ...config,
    scheme: process.env.AUDIT_E2E === "1" ? "agents-audit" : config.scheme,
    name: process.env.AUDIT_E2E === "1" ? "Agents Audit" : config.name,
    android: {
      ...config.android,
      package: process.env.AUDIT_E2E === "1" ? "dev.agents.mobile.audit" : config.android?.package,
    },
    web: {
      ...config.web,
      output: shouldUseStaticWebOutputForNativeBuild() ? "static" : config.web?.output,
    },
    extra: {
      ...config.extra,
      authClientId: envOrFallback("EXPO_PUBLIC_AUTH_CLIENT_ID", config.extra?.authClientId),
      copilotKitRuntimeUrl: envOrFallback(
        "EXPO_PUBLIC_COPILOTKIT_RUNTIME_URL",
        config.extra?.copilotKitRuntimeUrl,
      ),
    },
  };
};
