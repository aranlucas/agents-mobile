# Reopen and delete chats

Check the history drawer when a deletion is canceled, fails or succeeds.

## Sub-features

Unnamed chats, cancellation, row restoration and deleting the current chat.

## How to get to it (user POV)

Tap Chat history beside Trip Planner. Tap a row to open it or its delete control to request removal.

## Driving it with Vitest and Chromium

Preconditions: Doctor passed. The seeded Travel list has two rows.

Run `agents_drive history` once for this sequence.

1. Open Travel chat. Expect “Layers and good shoes.”
2. Open Chat history, tap Delete Plan Lisbon and Cancel. The delete control remains available.
3. Repeat and confirm Delete chat. Check restored.png for the error and the restored Plan Lisbon row.
4. Delete Travel chat and confirm. Close the list. The packing response disappears.
5. Reopen history. Check deleted.png for only Plan Lisbon. Open it and expect “Start in Alfama.”

## Gotchas

Cancel does not spend the first failed deletion. Travel chat is the fallback title for the unnamed packing conversation.
