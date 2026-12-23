import { expect, test } from "@playwright/test";
import { cameraToSun, setting, startApp } from "./helpers";

test.use({ viewport: { width: 900, height: 600 } });
test.beforeEach(({ page }) => startApp(page));

test("True Scale from the opening view keeps the camera outside the Sun", async ({ page }) => {
  await page.locator("#btn-settings").click();
  await setting(page, "True Scale").locator("input").check();
  await expect.poll(() => cameraToSun(page), { timeout: 15_000 }).toBeGreaterThan(300);
  await expect(page.locator(".caption p")).toHaveText("Sun");
  await setting(page, "True Scale").locator("input").uncheck();
  await expect.poll(() => cameraToSun(page), { timeout: 15_000 }).toBeLessThan(20);
});

test("pausing stops the clock but not the camera", async ({ page }) => {
  await page.locator("#btn-settings").click();
  await setting(page, "Run").locator("input").uncheck();
  const elapsed = () => page.evaluate(() => (window as any).__solar.getElapsed());
  const before = await elapsed();
  const start = await cameraToSun(page);
  await page.mouse.move(600, 300);
  await page.mouse.wheel(0, -300);
  await expect.poll(() => cameraToSun(page)).toBeLessThan(start - 1);
  expect(await elapsed()).toBe(before);
  await expect(page.locator("#tel-rate")).toHaveText("paused");
});

test("reverse time keeps its own switch and the slider stays positive", async ({ page }) => {
  await page.locator("#btn-settings").click();
  await setting(page, "Reverse Time").locator("input").check();
  await setting(page, "Speed Preset").locator("select").selectOption("×10");
  await expect(setting(page, "Speed").locator("input")).toHaveValue("10");
  const elapsed = () => page.evaluate(() => (window as any).__solar.getElapsed());
  const before = await elapsed();
  await expect.poll(elapsed).toBeLessThan(before);
  await expect(page.locator("#tel-rate")).toContainText("◀");
});

test("the quiz counts one answer per question", async ({ page }) => {
  await page.locator("#btn-quiz").click();
  await page.evaluate(() => {
    const quiz = (window as any).__solar.quiz;
    const { answer } = quiz.questions[quiz.index];
    const chip = [...document.querySelectorAll<HTMLElement>(".quiz-option")].find(
      (el) => el.textContent === answer
    )!;
    for (let i = 0; i < 5; i++) chip.click();
  });
  await expect(page.locator("#quiz-score")).toHaveText("Score 1");
  await expect(page.locator("#quiz-progress")).toHaveText("Q 2 / 6");
  await page.waitForTimeout(1600);
  await expect(page.locator("#quiz-progress")).toHaveText("Q 2 / 6");
});

test("search lists bodies as soon as it opens", async ({ page }) => {
  await page.locator("#btn-search").click();
  await expect(page.locator(".palette-item")).toHaveCount(12);
});

test("orbit rings do not hide the sky behind them", async ({ page }) => {
  const writes = await page.evaluate(() =>
    Object.values((window as any).__solar.solarSystem).filter(
      (body: any) => body.path?.material.depthWrite
    ).length
  );
  expect(writes).toBe(0);
});

test("the Rings of Saturn card shows real values", async ({ page }) => {
  await page.keyboard.press("Control+k");
  await page.keyboard.type("rings");
  await page.keyboard.press("Enter");
  await expect(page.locator("#info-radius")).toHaveText("140,000 km (outer edge)");
  await expect(page.locator("#info-day")).toHaveText("—");
  await expect(page.locator("#info-year")).toHaveText("—");
});

test("moon cards show the distance from the planet", async ({ page }) => {
  await page.keyboard.press("5");
  await expect(page.locator("#info-distance")).toHaveText("384,400 km from Earth");
});

test("previous and next buttons have names, and help links to the credits", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Previous body" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next body" })).toBeVisible();
  await page.locator("#btn-help").click();
  await expect(page.locator("#credits-link")).toHaveAttribute("href", /solar-system#credits$/);
});

test("the tour flies smoothly from a focused planet and focuses each stop", async ({ page }) => {
  await page.keyboard.press("8"); // Saturn, far from the scene centre
  const jump = await page.evaluate(() => {
    const { fakeCamera, tour, THREE } = (window as any).__solar;
    const at = () => fakeCamera.getWorldPosition(new THREE.Vector3());
    const from = at();
    tour.start();
    tour.update(performance.now());
    return at().distanceTo(from);
  });
  expect(jump).toBeLessThan(0.1);
  await expect(page.locator(".caption p")).toHaveText("Sun", { timeout: 15_000 });
  await expect(page.locator(".caption p")).toHaveText("Mercury", { timeout: 20_000 });
  expect(await page.evaluate(() => (window as any).__solar.options.focus)).toBe("Mercury");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => (window as any).__solar.tour.isRunning())).toBe(false);
});
