# Compose, retry and stop

A traveler starts a new trip, recovers an unsent message and interrupts a reply without losing the next draft.

## Sub-features

Whitespace validation, send recovery, destination card, streaming, stop and saved conversation.

## How to get to it (user POV)

On Travel, tap New chat. Type in Plan a trip... and use Send. During a reply the same button becomes Stop.

## Driving it with Vitest and Chromium

Preconditions: Doctor passed. Leave the first token refresh unused.

Run `agents_drive composer` once for these actions in order.

1. Choose New chat and type spaces. The Lisbon response disappears and Send stays disabled.
2. Send Plan Kyoto. Read the error and the unchanged input in unsent.png.
3. Tap Send again. In retried.png expect one user message, “Received: Plan Kyoto”, a Kyoto card and an empty input.
4. Send Stream a reply. Type Next travel draft. Compare streaming.png and stopped.png after Stop. Partial reply and the draft stay visible. Send is enabled again.
5. Open Plan Lisbon from Chat history, then reopen Plan Kyoto. Check both replies in reopened.png.

## Gotchas

Only the exact text Stream a reply pauses the fixture. A retry starts with the existing draft. Retyping it would hide data loss.
