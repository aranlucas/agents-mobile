# Roadmap

Each line says what you can do once it ships. Gateway work is in the [agents roadmap](https://github.com/aranlucas/agents/blob/main/ROADMAP.md). Grocery shopping features belong in `grocery-agent-mobile`, not this app's grocery tab.

## Known bugs

- There is no sign-in screen. The gateway requires a Clerk token for all four agents, so without a session every message fails with "Your message was not sent".
- Dark mode is half applied: the tab bar turns black while screens stay white, and the status bar text can turn white on a white header.

## Now

- Sign in and sign out with your Clerk account from the app.
- Reopen your earlier conversations in each tab after restarting the app.
- Delete a conversation.

## Next

- Get a push notification when a long reply finishes while the app is in the background.
- See which model wrote each reply and how many tokens it used.
- Rename a conversation.
- Stop a reply while it is still streaming.

## Later

- Share a trip with the people travelling with you.
