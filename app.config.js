const appJson = require("./app.json");

function envOrFallback(name, fallback) {
  // oxlint-disable-next-line typescript/prefer-nullish-coalescing
  return process.env[name] || fallback || "";
}

function shouldUseStaticWebOutputForNativeBuild() {
  return ["android", "ios"].includes(process.env.EAS_BUILD_PLATFORM);
}

module.exports = ({ config }) => {
  const baseConfig = {
    ...appJson.expo,
    ...config,
    scheme: config.scheme ?? appJson.expo.scheme,
  };

  const baseExtra = {
    ...appJson.expo.extra,
    ...config.extra,
  };

  return {
    ...baseConfig,
    scheme: process.env.AUDIT_E2E === "1" ? "agents-audit" : baseConfig.scheme,
    name: process.env.AUDIT_E2E === "1" ? "Agents Audit" : baseConfig.name,
    android: {
      ...baseConfig.android,
      package:
        process.env.AUDIT_E2E === "1" ? "dev.agents.mobile.audit" : baseConfig.android?.package,
    },
    web: {
      ...baseConfig.web,
      output: shouldUseStaticWebOutputForNativeBuild() ? "static" : baseConfig.web?.output,
    },
    extra: {
      ...baseExtra,
      authClientId: envOrFallback("EXPO_PUBLIC_AUTH_CLIENT_ID", baseExtra.authClientId),
      copilotKitRuntimeUrl: envOrFallback(
        "EXPO_PUBLIC_COPILOTKIT_RUNTIME_URL",
        baseExtra.copilotKitRuntimeUrl,
      ),
    },
  };
};
