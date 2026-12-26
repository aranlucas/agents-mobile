---
name: verify
description: Verify Agents Mobile screens, chat state, navigation and runtime changes in headless Chromium with Expo Web fixtures. Skip for documentation or release-only changes.
---

# Verify Agents Mobile

Use one zsh at a fresh checkout root on macOS with Node 26, pnpm and the repo's Chromium. One run per checkout. Use the default pnpm store or set PNPM_STORE_DIR. Never use real accounts. The audit adapter seeds two Travel chats in memory per page. No migration is needed.

## Run identity

Paste this block first, including in a fresh cleanup shell. Keep the printed assignments from Launch. Use an empty evidence directory outside the checkout.

```sh
agents_identity() {
  [[ -d $RUN && -d $EVIDENCE && -d $REPO && $RUN = /* && $EVIDENCE = /* &&
     $RUN = ${RUN:A} && $EVIDENCE = ${EVIDENCE:A} && $RUN != / && $RUN != "$REPO" &&
     $REPO != "$RUN"/* && $EVIDENCE != "$REPO" && $EVIDENCE != "$REPO"/* &&
     $EVIDENCE != "$RUN" && $EVIDENCE != "$RUN"/* && $RUN != "$EVIDENCE"/* ]] &&
  stat -f '%d:%i %N' "$RUN" "$REPO" "$EVIDENCE" "$RUN/ports"
}
agents_valid() {
  setopt localoptions pipefail
  [[ -f $RUN/.agents-run && ! -L $RUN/.agents-run && -f $RUN/ports && ! -L $RUN/ports ]] &&
  agents_identity | cmp - "$RUN/.agents-run"
}
```

## Launch

The iOS flag selects static HTML only. This builds web. After edits or failure, clean up and launch again.

```sh
REPO=${PWD:A}; RUN=$(mktemp -d) && RUN=${RUN:A} || RUN=; EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d)}
[[ -n $EVIDENCE && ! -L $EVIDENCE ]] && EVIDENCE=${EVIDENCE:A}
printf 'RUN=%q REPO=%q EVIDENCE=%q\n' "$RUN" "$REPO" "$EVIDENCE"
agents_iso() { env -i PATH="$PATH" HOME="${RUN:?}/home" PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}" CI=1 HUSKY=0 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 AUDIT_E2E=1 "$@" </dev/null; }
agents_manifest() {
  setopt localoptions pipefail
  if [[ $1 = site ]]; then cd "$RUN/site" && find . -type f -print0; else git ls-files -co --exclude-standard -z -- ':!.env*'; fi |
  node -e 'const fs=require("fs"); for(const f of fs.readFileSync(0,"utf8").split("\0").filter(Boolean).sort()) {const s=fs.statSync(f);console.log(JSON.stringify([f,s.mtimeMs,s.isFile()?require("crypto").hash("sha256",fs.readFileSync(f)):s.size]))}'
}
agents_launch() {
  setopt localoptions noclobber
  [[ -n $RUN && -n $EVIDENCE && ! -L $EVIDENCE ]] && mkdir -p "$EVIDENCE" && mkdir "$RUN/home" &&
  : > "$RUN/ports" && agents_identity > "$RUN/.agents-run" && agents_valid || return 1
  agents_manifest sources > "$RUN/sources" && test -s "$RUN/sources" || return 1
  agents_iso pnpm install --frozen-lockfile --store-dir "${PNPM_STORE_DIR:-$HOME/Library/pnpm/store}" > "$EVIDENCE/build.log" 2>&1 || return 1
  agents_iso env EAS_BUILD_PLATFORM=ios pnpm exec expo export --platform web --output-dir "$RUN/site" >> "$EVIDENCE/build.log" 2>&1 || return 1
  (cd "$RUN/site" && test -s index.html && agents_manifest site > "$RUN/build")
}
agents_launch && echo 'Run Doctor'
```

## Doctor and drive

Proceed only on success. Each invocation serves the export and runs pinned Portless in the same Vitest worker on private loopback ports. The worker checks both listeners and the routed HTML before opening Chromium. There is no detached proxy or login-backed web script.

```sh
agents_doctor() {
  setopt localoptions pipefail
  agents_valid && [[ ${PWD:A} = "$REPO" && -s $RUN/build && -s $RUN/sources ]] &&
  agents_manifest sources | cmp - "$RUN/sources" && (cd "$RUN/site" && agents_manifest site | cmp - "$RUN/build") &&
  agents_iso env AGENTS_VERIFY_RUN="$RUN" AGENTS_EVIDENCE="$EVIDENCE" pnpm exec vitest run test/web-journeys.test.ts --reporter verbose -t "^(ready|${1:-ready})$"
}
agents_drive() { case "$1" in composer|history|tabs) agents_doctor "$1";; *) return 1;; esac; }
agents_doctor
```

Open resumed.png and check Lisbon and New chat. Run every journey in the [feature map](features/README.md). Inspect the PNGs, printed accessibility trees and action traces.

## Clean up

After interruption, wait for Vitest to exit. In a new zsh paste Run identity and the printed assignments first. If inspection fails or a port is occupied, keep the run and investigate. Never signal a PID from a file or a command that mentions the run.

```sh
agents_cleanup() {
  agents_valid && [[ ${PWD:A} != "$RUN" && ${PWD:A} != "$RUN"/* ]] || return 1
  node --input-type=module - "$RUN" <<'NODE' || return 1
import {readFileSync} from "node:fs"
import {createServer} from "node:net"
import {once} from "node:events"
const run = process.argv[2]
for (const line of readFileSync(run+"/ports","utf8").split("\n").filter(Boolean)) {
  const {pid, started, root, port} = JSON.parse(line)
  if (root !== run || !started || !Number.isSafeInteger(pid) || pid < 2) throw Error("Invalid worker")
  try { process.kill(pid,0); throw Error("Worker PID in use") } catch(e) { if(e.code !== "ESRCH") throw e }
  if (port === 0) continue
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid port")
  const server = createServer().listen(port,"127.0.0.1")
  await once(server,"listening")
  server.close()
}
NODE
  agents_valid && rm -rf "${RUN:?}" && test -d "$EVIDENCE" && echo "$EVIDENCE"
}
agents_cleanup
```

Report commands, visible outcomes, failures and evidence path. Run pnpm verify in a disposable checkout because it writes dist. Real login, gateway traffic, native appearance and device behavior remain unverified.
