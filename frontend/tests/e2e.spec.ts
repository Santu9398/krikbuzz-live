import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568 },
  { name: "mobile-375", width: 375, height: 667 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1366", width: 1366, height: 768 },
  { name: "desktop-1920", width: 1920, height: 1080 },
];

test.describe("Krikbuzz Live E2E & Responsive Verification", () => {
  test("home, registration, live match, ask match, chat, and responsive layouts", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto("/");
    await expect(page.getByText("Hyderabad Hawks vs Bengaluru Blazers").first()).toBeVisible({
      timeout: 15_000,
    });
    await page.screenshot({ path: "docs/home-desktop.png", fullPage: false });

    // Responsive check across all required breakpoints
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `Horizontal overflow at ${vp.name}`).toBe(false);
    }

    await page.setViewportSize({ width: 1366, height: 768 });

    // Register a unique fan account
    const uniqueEmail = `e2e-fan-${Date.now()}@example.com`;
    await page.goto("/register");
    await page.getByLabel("Display name").fill("E2E Fan");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password (min 8 characters)").fill("E2EPassword123!");
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(page).toHaveURL(/\/matches\/demo/);
    await expect(page.getByText("Live Match Scoreboard").or(page.getByText("Ball-by-Ball Commentary")).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "docs/live-mobile.png", fullPage: false });
    await page.setViewportSize({ width: 1366, height: 768 });

    // Ask the Match grounded + unsupported test via SPA navigation
    await page.getByRole("link", { name: "Ask AI" }).click();
    await expect(page).toHaveURL(/\/ask/);
    await page.getByLabel("Ask a match question").fill("What is the current run rate?");
    await page.getByLabel("Submit match question").click();
    await expect(page.getByText(/current run rate is/i).first()).toBeVisible({ timeout: 15_000 });

    await page.getByLabel("Ask a match question").fill("What is the weather in Mars?");
    await page.getByLabel("Submit match question").click();
    await expect(
      page.getByText("I can only answer questions supported by the available data for this match.")
    ).toBeVisible({ timeout: 15_000 });

    // Fan chat test via SPA navigation
    await page.getByRole("link", { name: "Fan Chat" }).click();
    await expect(page).toHaveURL(/\/chat/);
    const msgText = `Go Hawks ${Date.now()}`;
    await page.getByLabel("Fan chat message").fill(msgText);
    await page.getByLabel("Send chat message").click();
    await expect(page.getByText(msgText)).toBeVisible({ timeout: 15_000 });

    // Scorecard & Leaderboard SPA check
    await page.getByRole("link", { name: "Scorecard" }).click();
    await expect(page).toHaveURL(/\/scorecard/);
    await expect(page.getByText(/Batting|Batter/i).first()).toBeVisible({ timeout: 15_000 });

    await page.getByRole("link", { name: "Leaderboard" }).click();
    await expect(page).toHaveURL(/\/leaderboard/);
    await expect(page.getByText("Prediction Leaderboard")).toBeVisible({ timeout: 15_000 });

    // Offline PWA verification: wait for SW registration, go offline, verify cached scorecard banner
    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(page.getByText(/Offline mode active/i)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("link", { name: "Scorecard" }).click();
    await expect(page.getByText(/Batting|Batter/i).first()).toBeVisible({ timeout: 10_000 });
    await page.context().setOffline(false);

    expect(consoleErrors).toEqual([]);
  });
});
