import { expect, test } from "@playwright/test";
import { cameraToSun, startApp } from "./helpers";

test.use({
  viewport: { width: 390, height: 780 },
  hasTouch: true,
  isMobile: true,
});
test.beforeEach(({ page }) => startApp(page));

test("pinching zooms the opening view and does not select a body", async ({ page }) => {
  const start = await cameraToSun(page);
  const cdp = await page.context().newCDPSession(page);
  const fingers = (gap: number) => [
    { x: 230 - gap, y: 420, id: 0 },
    { x: 230 + gap, y: 420, id: 1 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(30) });
  for (const gap of [40, 55, 70, 85]) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(gap) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => cameraToSun(page)).toBeLessThan(start * 0.7);
  await expect(page.locator(".caption p")).toHaveText("Solar System");
});

test("tapping near a small planet opens its card", async ({ page }) => {
  // A planet that is on screen, clear of the panels and of other bodies.
  const spot = await page.evaluate(() => {
    const { solarSystem, camera, THREE } = (window as any).__solar;
    const at = (body: any) => {
      const v = body.mesh.getWorldPosition(new THREE.Vector3()).project(camera);
      return { name: body.name, z: v.z, x: ((v.x + 1) * innerWidth) / 2, y: ((1 - v.y) * innerHeight) / 2 };
    };
    const all = Object.values(solarSystem).filter((b: any) => b.type !== "ring").map(at);
    return all.find((p) =>
      p.z < 1 && p.x > 30 && p.x < innerWidth - 30 && p.y > 60 && p.y < innerHeight - 130 &&
      p.name !== "Sun" &&
      all.every((o) => o === p || o.z > 1 || Math.hypot(o.x - p.x, o.y - p.y) > 45)
    );
  });
  expect(spot).toBeTruthy();
  await page.touchscreen.tap(spot!.x + 12, spot!.y);
  await expect(page.locator("#info-panel")).toHaveClass(/visible/);
  await expect(page.locator("#info-name")).toHaveText(spot!.name);
});

test("Free Roam is hidden, while search, tour and quiz stay", async ({ page }) => {
  await expect(page.locator("#btn-fps")).toBeHidden();
  for (const id of ["#btn-search", "#btn-tour", "#btn-quiz"]) {
    await expect(page.locator(id)).toBeVisible();
  }
});

test("the tools and the strip sit at the bottom and leave the scene clear", async ({ page }) => {
  const tools = (await page.locator(".toolbar").boundingBox())!;
  const strip = (await page.locator(".strip").boundingBox())!;
  expect(tools.y + tools.height).toBe(780);
  expect(strip.y + strip.height).toBe(tools.y);
  expect(strip.y).toBeGreaterThan(660);
});
