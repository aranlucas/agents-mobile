---
name: verify
description: Verify Agents Mobile screens, chat state, navigation and runtime changes in headless Chromium with Expo Web fixtures. Skip for documentation or release-only changes.
---

# Verify Agents Mobile

Use one zsh at the repo root on macOS with Node 26, pnpm, Python 3, jq and the Chromium installed by the repo setup. Use one run per checkout. Keep the printed paths for cleanup. Never use real accounts. The audit adapter seeds two Travel chats in memory on each load. No migration is needed.

## Launch

Use a fresh worktree with the default macOS pnpm store or set PNPM_STORE_DIR to your store root. The iOS flag only selects static HTML in app.config.js. This exports web only. Serve that directory on loopback through the pinned portless instead of running the login-backed web script.

```sh
REPO=$PWD; RUN=$(mktemp -d) || RUN=; EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d)}; APP=; URL=
printf 'RUN=%q REPO=%q EVIDENCE=%q\n' "$RUN" "$REPO" "$EVIDENCE"
agents_iso() { env -i PATH="$PATH" HOME="${RUN:?}/home" PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}" CI=1 HUSKY=0 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 AUDIT_E2E=1 "$@" </dev/null; }
agents_sources() {
  git ls-files -co --exclude-standard -z -- ':!.env*' | node -e 'const fs=require("fs"); for(const f of fs.readFileSync(0,"utf8").split("\0").filter(Boolean).sort()) {const s=fs.statSync(f);console.log(f,s.mtimeMs,s.isFile()?require("crypto").hash("sha256",fs.readFileSync(f)):s.size)}'
}
agents_proxy() { agents_iso env PORTLESS_STATE_DIR="$RUN/proxy" PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0 PORTLESS_PORT="${PORTLESS_PORT:?}" node_modules/.bin/portless "$@"; }
agents_launch() {
  setopt localoptions pipefail noclobber
  [[ -n $RUN && -n $EVIDENCE && $EVIDENCE = /* && $EVIDENCE != "$REPO"/* && $EVIDENCE != "$REPO" ]] || return 1
  mkdir "$RUN/home" && mkdir -p "$EVIDENCE" && echo "$RUN" > "$RUN/.agents-run" || return 1
  agents_sources > "$RUN/sources" && test -s "$RUN/sources" || return 1
  agents_iso pnpm install --frozen-lockfile --store-dir "${PNPM_STORE_DIR:-$HOME/Library/pnpm/store}" >>| "$EVIDENCE/build.log" 2>&1 || return 1
  agents_iso env EAS_BUILD_PLATFORM=ios pnpm exec expo export --platform web --output-dir "$RUN/site" >>| "$EVIDENCE/build.log" 2>&1 || return 1
  (cd "$RUN/site" && shasum index.html _expo/static/js/web/*.js) > "$RUN/build" || return 1
  PORTLESS_PORT=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})') || return 1
  echo "$PORTLESS_PORT" > "$RUN/port" || return 1
  URL="http://verify.agents.localhost:$PORTLESS_PORT"
  env -i PATH="$PATH" HOME="$RUN/home" PORTLESS_STATE_DIR="$RUN/proxy" PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0 PORTLESS_PORT="$PORTLESS_PORT" node_modules/.bin/portless run --no-worktree --name verify.agents sh -c 'echo "$$ $PORT" > "$1/server"; exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$1/site"' sh "$RUN" >>| "$EVIDENCE/server.log" 2>&1 </dev/null & APP=$!
  echo "$APP" > "$RUN/app" || return 1
  for i in {1..60}; do kill -0 "$APP" || return 1; [[ -s $RUN/server ]] && curl -q --resolve "verify.agents.localhost:$PORTLESS_PORT:127.0.0.1" --noproxy '*' -m 3 -fs "$URL/" -o /dev/null && return 0; sleep 1; done
  return 1
}
agents_launch && echo 'Run Doctor'
```

## Doctor and drive

Only proceed on success. After edits or failure, clean up and launch again. Doctor checks the checkout, export, proxy and listener, then opens the real seeded screen. Each drive repeats these checks.

```sh
agents_doctor() {
  setopt localoptions pipefail
  local server backend
  [[ -n $RUN && -n $APP && -s $RUN/build && -s $RUN/sources && -d $EVIDENCE && $PWD = "$REPO" && $URL = "http://verify.agents.localhost:$PORTLESS_PORT" ]] &&
  read -r server backend < "$RUN/server" && [[ $PORTLESS_PORT = $(cat "$RUN/port") && $APP = $(cat "$RUN/app") ]] &&
  agents_sources | cmp - "$RUN/sources" && (cd "$RUN/site" && shasum -cs "$RUN/build") &&
  agents_proxy doctor | grep 'PID file points to the responding proxy' &&
  agents_proxy list --json | jq -e --arg url "$URL" --argjson app "$APP" --argjson port "$backend" '.routes | length==1 and (.[0] | .url==$url and .pid==$app and .port==$port)' &&
  [[ $(ps -p "$server" -o ppid= | tr -d ' ') = "$APP" ]] &&
  lsof -nP -a -p "$server" -iTCP:"$backend" -sTCP:LISTEN | grep -F "127.0.0.1:$backend " &&
  curl -q --resolve "verify.agents.localhost:$PORTLESS_PORT:127.0.0.1" --noproxy '*' -m 10 -fs "$URL/" | cmp - "$RUN/site/index.html" &&
  agents_iso env AGENTS_VERIFY_PORT="$PORTLESS_PORT" AGENTS_EVIDENCE="$EVIDENCE" pnpm exec vitest run test/web-journeys.test.ts --reporter verbose -t "^(ready|${1:-ready})$"
}
agents_drive() { case "$1" in composer|history|tabs) agents_doctor "$1";; *) return 1;; esac; }
agents_doctor
```

Open resumed.png and check Lisbon and the enabled New chat control. Run every journey in the [feature map](features/README.md). Inspect the PNGs, printed accessibility trees and action traces in the evidence folder.

## Clean up

Paste the printed assignments first in a fresh zsh. This also works after the app exits.

```sh
agents_cleanup() {
  local app server backend proxy port pid
  [[ -n $RUN && $RUN != "$PWD" && $RUN != "$REPO" && -f $RUN/.agents-run && $(cat "$RUN/.agents-run") = "$RUN" && -d $EVIDENCE ]] || return 1
  ps -p $$ >/dev/null && lsof -a -p $$ -d cwd >/dev/null || return 1
  [[ -f $RUN/app ]] && app=$(cat "$RUN/app")
  [[ -f $RUN/server ]] && read -r server backend < "$RUN/server"
  [[ -f $RUN/port ]] && port=$(cat "$RUN/port")
  [[ -f $RUN/proxy/proxy.pid ]] && proxy=$(cat "$RUN/proxy/proxy.pid")
  for pid in $app $server; do ps -ww -p "$pid" -o command= | grep -Fq "$RUN" && kill -TERM "$pid"; done
  if [[ -n $proxy && -n $port ]] && lsof -a -p "$proxy" -iTCP:"$port" -sTCP:LISTEN >/dev/null; then HOME="$RUN/home" PORTLESS_STATE_DIR="$RUN/proxy" PORTLESS_PORT="$port" PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0 "$REPO/node_modules/.bin/portless" proxy stop || return 1; fi
  for pid in $app $server $proxy; do for i in {1..30}; do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done; kill -0 "$pid" 2>/dev/null && return 1; done
  for i in $port $backend; do lsof -nP -iTCP:"$i" -sTCP:LISTEN && return 1; done
  rm -rf "${RUN:?}" && test -d "$EVIDENCE" && echo "$EVIDENCE"
}
agents_cleanup
```

Report the commands, visible outcomes, failures and evidence path. Run the repo suite in a disposable checkout because it writes dist. Real login, gateway traffic, native appearance and device behavior remain unverified.
