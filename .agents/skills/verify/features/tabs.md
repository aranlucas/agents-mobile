# Switch planners and change appearance

Check independent drafts and the light interface on a narrow phone under both system preferences.

## Sub-features

Travel, Grocery, Fitness, Wellness, live appearance changes and text wrapping.

## How to get to it (user POV)

Type a draft on Travel, change the system appearance and use the four bottom tabs. Return to each planner to check its draft.

## Driving it with Vitest and Chromium

Preconditions: Doctor passed. Start on Travel at 390 by 844.

Run `agents_drive tabs` once for the following sequence.

1. Type Travel draft. Resize to 320 by 640 and switch to dark preference while the screen is open.
2. Tap Grocery, Fitness and Wellness. Each starts empty. Type the tab name followed by “ draft”. Return to Travel and check its original draft.
3. Switch back to light and revisit all four. Compare dark- and light-prefixed PNGs for matching headings, drafts, white bars and visible selected tabs.
4. Send a long message ending in 100 unbroken characters. Check the failed draft, retry and inspect long.png. The page stays 320 pixels wide and the reply wraps.

## Gotchas

Use each planner’s placeholder because previously opened tabs keep their own Message boxes. Change appearance after the page loads to exercise the live preference listener.
