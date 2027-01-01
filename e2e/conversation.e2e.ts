import { test, expect } from "e2e";

// Real routes/screens, controlled session and conversation ports.
// A failed auth refresh must preserve the draft and allow a successful retry.
test("recovers an unsent draft, renders the reply and keeps tab drafts separate", async ({
  app,
  screen,
  platform,
}) => {
  await app.open();
  await expect(screen.getByText("Trip Planner")).toBeVisible();
  // Launch resumes the last conversation, so start a clean one.
  await expect(screen.getByText("Start in Alfama.")).toBeVisible();
  await screen.getByRole("button", "New chat").tap();
  await expect(screen.getByText("Start in Alfama.")).toHaveCount(0);

  const input =
    platform === "web" ? screen.getByPlaceholder("Plan a trip...") : screen.getByLabel("Message");

  await input.fill("Plan Kyoto");
  await screen.getByRole("button", "Send").tap();
  await expect(screen.getByText(/^Your message was not sent/)).toBeVisible();
  await expect(input).toHaveValue("Plan Kyoto");

  // A browser has no keyboard action button, so Enter must send there too.
  if (platform === "web") await input.press("Enter");
  else await screen.getByRole("button", "Send").tap();

  await expect(input).toHaveValue("");
  await expect(screen.getByText("Received: Plan Kyoto")).toBeVisible();
  await expect(screen.getByText("Kyoto", { exact: true })).toBeVisible();
  await expect(screen.getByText(/^Your message was not sent/)).toHaveCount(0);
  await input.fill("Stream a reply");
  await screen.getByRole("button", "Send").tap();
  await expect(screen.getByText("Partial reply")).toBeVisible();
  await input.fill("Next travel draft");
  await screen.getByRole("button", "Stop").tap();
  await expect(screen.getByRole("button", "Send")).toBeEnabled();
  await expect(screen.getByText("Partial reply")).toBeVisible();
  await screen.getByText("Grocery", { exact: true }).tap();

  const grocery =
    platform === "web"
      ? screen.getByPlaceholder("Plan meals, find deals...")
      : screen.getByLabel("Message");

  await expect(grocery).toHaveValue("");
  await grocery.fill("Milk");
  await screen.getByText("Travel", { exact: true }).tap();
  await expect(input).toHaveValue("Next travel draft");
  await expect(screen.getByText("Received: Plan Kyoto")).toBeVisible();
});

test("reopens, starts and deletes conversations, and restores a row that failed to delete", async ({
  app,
  screen,
}) => {
  await app.open();
  await expect(screen.getByText("Start in Alfama.")).toBeVisible();
  await expect(screen.getByText("Lisbon", { exact: true })).toBeVisible();

  await screen.getByRole("button", "Chat history").tap();
  await expect(screen.getByText("Yesterday", { exact: true })).toBeVisible();
  await screen.getByRole("button", "Open Travel chat").tap();
  await expect(screen.getByText("Layers and good shoes.")).toBeVisible();
  await expect(screen.getByText("Start in Alfama.")).toHaveCount(0);

  await screen.getByRole("button", "Chat history").tap();
  await screen.getByRole("button", "Delete Plan Lisbon").tap();
  await screen.getByRole("button", "Cancel").tap();
  await screen.getByRole("button", "Delete Plan Lisbon").tap();
  await screen.getByRole("button", "Delete chat").tap();
  await expect(screen.getByText(/^Couldn’t delete “Plan Lisbon”/)).toBeVisible();
  await expect(screen.getByRole("button", "Open Plan Lisbon")).toBeVisible();

  // Deleting the open conversation leaves the tab in a new one.
  await screen.getByRole("button", "Delete Travel chat").tap();
  await screen.getByRole("button", "Delete chat").tap();
  await expect(screen.getByText(/^Couldn’t delete/)).toHaveCount(0);
  await expect(screen.getByRole("button", "Open Travel chat")).toHaveCount(0);
  await screen.getByRole("button", "Close").tap();
  await expect(screen.getByText("Layers and good shoes.")).toHaveCount(0);

  await screen.getByRole("button", "Chat history").tap();
  await screen.getByRole("button", "Open Plan Lisbon").tap();
  await expect(screen.getByText("Start in Alfama.")).toBeVisible();
  // The list has its own “New chat” button until it has slid away.
  await expect(screen.getByRole("button", "Close")).toHaveCount(0);
  await screen.getByRole("button", "New chat").tap();
  await expect(screen.getByText("Start in Alfama.")).toHaveCount(0);
});
