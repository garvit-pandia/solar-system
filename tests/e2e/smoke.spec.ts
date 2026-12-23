import { expect, test } from "@playwright/test";

test("the page loads, starts and logs no errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });

  await page.goto("./");
  await expect(page.locator("#loader-percentage")).toHaveText("100%", {
    timeout: 45_000,
  });
  await page.locator("#loading").click();
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("#sim-date")).toContainText("UTC");
  expect(problems).toEqual([]);
});
