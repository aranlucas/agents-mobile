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

  const input =
    platform === "web" ? screen.getByPlaceholder("Plan a trip...") : screen.getByLabel("Message");

  await input.fill("Plan Kyoto");
  await screen.getByRole("button", "Send").tap();
  await expect(screen.getByText(/^Your message was not sent/)).toBeVisible();
  await expect(input).toHaveValue("Plan Kyoto");
  await screen.getByRole("button", "Send").tap();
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
