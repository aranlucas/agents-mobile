# Repository instructions

- Verify with `pnpm verify` (about 12 seconds warm). Install Chromium once with `pnpm exec e2e-web install chromium` (add `--with-deps` on Linux). No emulator or secrets needed. Not covered: native builds, real sign-in and the live gateway.
- `src/native-markdown` wraps `react-native-markdown-display` with streaming repair, tables and task lists; keep its tests in `test/native-markdown`.
- SecureStore holds only the refresh token.

## Conventions

- Before adding a script, try an existing tool's flags, declarative config, a maintained plugin, then a one-line package.json script. Put assertions in Vitest. A custom script needs Vitest coverage and a first comment naming the native option that could not cover it and why; quote it in the PR.
- Prefer existing dependencies, then maintained, widely adopted, typed libraries. In the PR, justify new dependencies or name the library rejected when writing an equivalent. Use zod for agent configuration and tool payloads, expo-secure-store for tokens, and Better Auth with Expo PKCE.
- Before adding a test, name the behavior, a credible mistake it catches, and an independently justified expected result. Do not reproduce implementation logic in assertions or mocks. Protect contracts, not internal structure.
- Never delete or weaken a failing test just to make the suite pass.
