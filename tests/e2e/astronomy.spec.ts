import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { startApp } from "./helpers";

test.use({ viewport: { width: 900, height: 600 } });
test.beforeEach(({ page }) => startApp(page));

const goTo = async (page: Page, date: string) => {
  await page.locator("#sim-date").click();
  await page.locator("#date-input").fill(date);
  await page.locator("#btn-date-go").click();
};

test("the August 2026 eclipse is announced and View flies to Earth", async ({ page }) => {
  await goTo(page, "2026-08-12T17:46");
  await expect(page.locator("#event-title")).toHaveText("Total solar eclipse");
  await expect(page.locator("#event-body")).toContainText("12 August 2026");
  await page.locator("#btn-event-view").click();
  await expect(page.locator(".caption p")).toHaveText("Earth");
  await expect(page.locator("#event-toast")).toBeHidden();
});

test("the clock stops at the end of the accurate range", async ({ page }) => {
  await goTo(page, "2050-12-31T23:50");
  await page.evaluate(() => ((window as any).__solar.options.speed = 100));
  await expect
    .poll(() => page.evaluate(() => (window as any).__solar.options.clock))
    .toBe(false);
  await expect(page.locator("#tel-rate")).toHaveText("paused");
});

test("cards say when a position or a surface is not the real one", async ({ page }) => {
  const note = page.locator("#info-note");
  const open = (name: string) =>
    page.evaluate((n) => {
      const { infoPanel, solarSystem } = (window as any).__solar;
      infoPanel.open(solarSystem[n].mesh.userData.body);
    }, name);
  await open("Titan");
  await expect(note).toHaveText("Position approximate.");
  await open("Ceres");
  await expect(note).toHaveText("Surface is an artist's impression.");
  await open("Mars");
  await expect(note).toBeHidden();
});

test("Apollo 11 is on the side of the Moon that faces Earth", async ({ page }) => {
  const degrees = await page.evaluate(() => {
    const { solarSystem, THREE } = (window as any).__solar;
    const moon = solarSystem.Moon;
    const centre = moon.mesh.getWorldPosition(new THREE.Vector3());
    const toEarth = solarSystem.Earth.mesh.getWorldPosition(new THREE.Vector3()).sub(centre);
    const site = moon.labels.elements[0].getWorldPosition(new THREE.Vector3()).sub(centre);
    return THREE.MathUtils.radToDeg(toEarth.angleTo(site));
  });
  // The landing site is 23.5 degrees from the middle of the near side, and the
  // Moon rocks by up to 8 degrees.
  expect(degrees).toBeGreaterThan(14);
  expect(degrees).toBeLessThan(33);
});
