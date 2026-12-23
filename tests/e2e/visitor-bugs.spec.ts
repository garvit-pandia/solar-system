import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { cameraToSun, setting, startApp } from "./helpers";

test.use({ viewport: { width: 900, height: 600 } });
test.beforeEach(({ page }) => startApp(page));

const landed = (page: Page) =>
  page.waitForFunction(() => !(window as any).__solar.isFlying());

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
  await page.mouse.move(400, 300);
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
  await landed(page);
  const jump = await page.evaluate(() => {
    const { fakeCamera, tour, isFlying, THREE } = (window as any).__solar;
    const at = () => fakeCamera.getWorldPosition(new THREE.Vector3());
    const from = at();
    tour.start();
    return isFlying() ? at().distanceTo(from) : NaN;
  });
  expect(jump).toBeLessThan(0.1);
  await expect(page.locator(".caption p")).toHaveText("Sun", { timeout: 15_000 });
  await expect(page.locator(".caption p")).toHaveText("Mercury", { timeout: 20_000 });
  expect(await page.evaluate(() => (window as any).__solar.options.focus)).toBe("Mercury");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => (window as any).__solar.tour.isRunning())).toBe(false);
});

test("the settings panel opens from the toolbar and closes with its own button", async ({ page }) => {
  const opener = page.locator("#btn-settings");
  await opener.click();
  await expect(setting(page, "True Scale")).toBeVisible();
  await expect(opener).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(setting(page, "True Scale")).toBeHidden();
  await expect(opener).toHaveAttribute("aria-expanded", "false");
});

test("the arrows fly to each stop, keep the card in step and lead back to the whole system", async ({ page }) => {
  const caption = page.locator(".caption p");
  await expect(caption).toHaveText("Solar System");
  for (const name of ["Sun", "Mercury", "Venus"]) {
    await page.locator("#btn-next").click();
    await expect(caption).toHaveText(name);
    await expect(page.locator("#info-name")).toHaveText(name);
    await landed(page);
  }
  await page.keyboard.press("Home");
  await expect(caption).toHaveText("Solar System");
  await expect(page.locator("#info-panel")).not.toHaveClass(/visible/);
  await landed(page);
  expect(await cameraToSun(page)).toBeGreaterThan(30);
});

test("dragging the opening view turns around the Sun and keeps it in place", async ({ page }) => {
  const sun = () =>
    page.evaluate(() => {
      const { solarSystem, camera, fakeCamera, THREE } = (window as any).__solar;
      const p = solarSystem.Sun.mesh.getWorldPosition(new THREE.Vector3()).project(camera);
      return { x: p.x, y: p.y, camera: fakeCamera.getWorldPosition(new THREE.Vector3()).x };
    });
  await page.waitForTimeout(1000); // the view settles beside the tools
  const before = await sun();
  await page.mouse.move(500, 200);
  await page.mouse.down();
  await page.mouse.move(700, 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await sun()).camera - before.camera)).toBeGreaterThan(5);
  const after = await sun();
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(0.02);
});

test("scrolling far out from a planet returns to the whole system", async ({ page }) => {
  await page.keyboard.press("6"); // Mars
  await landed(page);
  await page.mouse.move(700, 200);
  await expect
    .poll(async () => {
      for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 120);
      return page.locator(".caption p").textContent();
    }, { timeout: 15_000 })
    .toBe("Solar System");
});

test("clicking a planet's name flies to it, and constellations start switched off", async ({ page }) => {
  const spot = await page.waitForFunction(() => {
    const names = (window as any).__solar.bodyNames.entries;
    const e = names.find((n: any) => n.name === "Jupiter" && n.shown);
    return e && { x: e.x + e.width / 2, y: e.y };
  });
  const { x, y } = (await spot.jsonValue())!;
  expect(await page.evaluate(() => (window as any).__solar.options.showConstellations)).toBe(false);
  await page.mouse.click(x, y);
  await expect(page.locator(".caption p")).toHaveText("Jupiter");
});
