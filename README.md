# Agents Mobile

[![CI](https://github.com/aranlucas/agents-mobile/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aranlucas/agents-mobile/actions/workflows/ci.yml)

Expo client for travel, grocery, fitness, and wellness workflows served by the Go [Agents gateway](https://github.com/aranlucas/agents).

[Check gateway readiness](https://agents.lucasarango.space/ready) before debugging the mobile connection. Sign-in uses the configured runtime URL as the token audience.

![Three cables connect a switchboard to travel, grocery and fitness services.](docs/images/cover.jpg)

## Run

Use the Node.js version in [`.node-version`](.node-version) and pnpm version in [`package.json`](package.json). Android builds need an Android SDK with `ANDROID_HOME` set; local iOS builds need macOS and Xcode.

```sh
pnpm install
pnpm android                 # or: pnpm ios, pnpm web
```

- Use a native development build, not Expo Go. Rebuild it after changing native dependencies or the Expo SDK; otherwise use `pnpm start`.
- `pnpm web` serves https://agents-mobile.localhost through [Portless](https://github.com/vercel-labs/portless); its first run may ask for `sudo`.
- The gateway must be an HTTPS URL, because the app sends sign-in tokens to it and uses the URL as the token audience. Local `http://` gateways, including the Android emulator host, are not supported.

## Configure sign-in

[`varlock`](https://varlock.dev) loads these from the `/agents-mobile` folder of our Infisical (`dev` environment) through [`.env.schema`](.env.schema) when you run `pnpm start`, `web`, `android` or `ios`. It reads the login from the macOS Keychain service `infisical-personal-dev`. Without Infisical, set `NO_INFISICAL=true` and put the values in `.env.local`. EAS environments still hold their own copies:

- `EXPO_PUBLIC_AUTH_CLIENT_ID`: a public client created at https://auth.lucasarango.space/account/operator, one per environment. Redirect `agents://auth/sso-callback` (a custom Expo scheme changes it), `token_endpoint_auth_method` `none`, `authorization_code` with S256 PKCE, and `refresh_token`. No secret or logout redirect.
- `EXPO_PUBLIC_COPILOTKIT_RUNTIME_URL`: `https://agents-gateway-development.up.railway.app` for development and preview, `https://agents-gateway.up.railway.app` for production. It is also the token audience.

Public sign-up is closed. An operator with `D1_ACCOUNT_ID`, `D1_DATABASE_ID` and `D1_API_TOKEN` set runs `pnpm run create-user member@example.test "Member"` in the auth repo and delivers the generated password securely.

## Check

```sh
pnpm exec e2e-web install chromium   # once; add --with-deps on Linux
pnpm verify
```

This needs no emulator or secrets. The [Android workflow](.github/workflows/android-apk.yml) builds the release APK and runs the emulator journey; `AUDIT_E2E=1` builds swap auth and the gateway for in-app fakes (see [`e2e/`](e2e)). EAS build profiles are in [`eas.json`](eas.json).
