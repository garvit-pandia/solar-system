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
  // On a slow machine the app closes this screen by itself after 30 seconds.
  await page.evaluate(() => document.getElementById("loading")!.click());
  // Sending all the maps to a software renderer can block the page for a while.
  await expect(page.locator("#loading")).toBeHidden({ timeout: 25_000 });
  await expect(page.locator("#sim-date")).toContainText("UTC");
  expect(problems).toEqual([]);

  // Compressed files store the top row first. Unless the app turns them over,
  // every planet is drawn upside down.
  const maps = await page.evaluate(() => {
    const { solarSystem } = (window as any).__solar;
    return Object.values<any>(solarSystem)
      .filter((body) => body.map.isCompressedTexture)
      .map((body) => [body.name, body.map.flipY, body.map.repeat.y, body.map.offset.y]);
  });
  expect(maps.length).toBeGreaterThan(10);
  for (const [name, ...rest] of maps) expect([name, ...rest]).toEqual([name, false, -1, 1]);
});
