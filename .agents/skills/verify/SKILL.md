---
name: verify
description: Check an Agents Mobile change by running the real screens in a headless phone-sized browser with a pretend session and agent, then chatting on each tab. Use after changing screens, the composer, tabs, state cards or the runtime ports. Skip for docs, EAS and CI-only changes.
---

# Verify Agents Mobile

`AUDIT_E2E=1` swaps sign-in and the gateway for the pretend ones in `e2e/runtime.tsx`. The routes and screens are the real ones. No secrets, accounts or emulator are needed.

## Launch

Run from the repo root. Pick another port if 8091 is busy.

```sh
OUT=$(mktemp -d)
pnpm install --frozen-lockfile
export AUDIT_E2E=1 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1
pnpm exec expo export --platform web
pnpm exec expo serve --port 8091 > "$OUT/web.log" 2>&1 & echo $! > "$OUT/pid"
curl -sf --retry 30 --retry-connrefused --retry-delay 1 -o /dev/null http://localhost:8091 && echo up
```

After a change, export again and reload the page.

## Drive

Travel opens on its seeded `Plan Lisbon` chat, so start a new one first. The first send always fails, on purpose. The draft must survive it.

```sh
pw() { (cd "$OUT" && npx -y @playwright/cli@latest -s=agents "$@"); }
send() { pw fill 'getByRole("textbox",{name:"Message"})' "$1"; pw click 'getByRole("button",{name:"Send"})'; }
pw open http://localhost:8091
pw resize 390 844
pw screenshot --filename=resumed.png
pw click 'getByRole("button",{name:"New chat"})'
send 'Plan Kyoto'
pw --raw eval '() => [document.querySelector("textarea").value, document.body.innerText.includes("not sent")]'
pw screenshot --filename=not-sent.png
pw click 'getByRole("button",{name:"Send"})'
pw --raw eval '() => [document.querySelector("textarea").value, document.body.innerText.includes("Received: Plan Kyoto")]'
pw screenshot --filename=reply.png
send 'Stream a reply'
pw click 'getByRole("button",{name:"Stop"})'
pw screenshot --filename=stopped.png
pw click 'getByRole("button",{name:"Chat history"})'
pw click 'getByRole("button",{name:"Delete Plan Lisbon"})'
pw click 'getByRole("button",{name:"Delete chat"})'
pw screenshot --filename=delete-failed.png
pw click 'getByRole("button",{name:"Close"})'
pw click 'getByRole("tab",{name:"Grocery"})'
pw screenshot --filename=grocery.png
```

Expect `["Plan Kyoto", true]`, then `["", true]`. Open the PNGs: the Lisbon chat with its card, the error, the reply with its Kyoto card, `Partial reply` with Send back, the chat list with a failed delete (the first one always fails) and its row back, and an empty Grocery chat.

Then try to break it. Once two tabs have been opened, find the box by its placeholder, such as `getByPlaceholder("Plan a trip...")`.

- only spaces in the box: Send must stay disabled
- a very long message and one long unbroken word: nothing may scroll sideways
- a draft on Travel, then another tab and back: the draft must still be there
- Fitness and Wellness, dark mode (`pw run-code 'async page => page.emulateMedia({colorScheme:"dark"})'`), and a 320 px window
- `pw --raw console error`: only the missing `favicon.ico` is expected

To see another agent state or reply, edit `e2e/runtime.tsx`. Don't commit the edit unless the test needs it. `pnpm verify` is the full check.

## Clean up

```sh
pw close
kill "$(cat "$OUT/pid")"
rm -rf "${OUT:?}" dist
```

## Report

Give the two printed results, what each PNG showed, and what you tried to break.
Say that these were not checked: real sign-in and the gateway (they need an account and a client ID), and native Android or iOS behavior. `README.md` has the Android fixture build, which needs an emulator.
