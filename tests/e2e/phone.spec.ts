import { expect, test, type Page } from "@playwright/test";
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

test("Free Roam, search, tour and quiz are offered, with Free Roam in reach", async ({ page }) => {
  for (const id of ["#btn-search", "#btn-tour", "#btn-quiz"]) {
    await expect(page.locator(id)).toBeVisible();
  }
  const button = (await page.locator("#btn-fps").boundingBox())!;
  expect(button.x + button.width).toBeLessThan(390);
});

const pose = (page: Page) =>
  page.evaluate(() => {
    const { fakeCamera, THREE } = (window as any).__solar;
    const ahead = fakeCamera.getWorldDirection(new THREE.Vector3());
    return { position: fakeCamera.position.toArray() as number[], ahead: ahead.toArray() as number[] };
  });
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));

test("Free Roam flies with the stick while another finger turns the view", async ({ page }) => {
  await page.locator("#btn-fps").tap();
  await expect(page.locator(".caption p")).toHaveText("Free Roam");
  for (const id of [".toolbar", ".strip", "#fps-hint"]) {
    await expect(page.locator(id)).toBeHidden();
  }
  const box = (await page.locator("#fly-stick").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: object[]) =>
    cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints });

  // Push forward: the camera moves the way it looks.
  const start = await pose(page);
  await touch("touchStart", [{ x, y, id: 0 }]);
  await touch("touchMove", [{ x, y: y - 60, id: 0 }]);
  await expect.poll(async () => apart((await pose(page)).position, start.position)).toBeGreaterThan(2);
  const moved = await pose(page);
  const step = moved.position.map((v, i) => v - start.position[i]);
  const forward = step.reduce((sum, v, i) => sum + v * start.ahead[i], 0) / Math.hypot(...step);
  expect(forward).toBeGreaterThan(0.99);
  expect(apart(moved.ahead, start.ahead)).toBeLessThan(0.01);

  // A second finger turns the view and the flight goes on.
  await touch("touchStart", [{ x, y: y - 60, id: 0 }, { x: 300, y: 300, id: 1 }]);
  await touch("touchMove", [{ x, y: y - 60, id: 0 }, { x: 200, y: 300, id: 1 }]);
  await expect.poll(async () => apart((await pose(page)).ahead, start.ahead)).toBeGreaterThan(0.3);
  const turned = await pose(page);
  await expect.poll(async () => apart((await pose(page)).position, turned.position)).toBeGreaterThan(0.5);

  // Letting go stops the flight.
  await touch("touchEnd", []);
  await page.waitForTimeout(1500);
  const rest = await pose(page);
  await page.waitForTimeout(500);
  expect(apart((await pose(page)).position, rest.position)).toBeLessThan(0.01);

  // Done leaves the camera there and brings the controls back.
  await page.locator("#btn-fly-done").tap();
  await expect(page.locator(".caption p")).toHaveText("Free Look");
  await expect(page.locator("#fly-stick")).toBeHidden();
  await expect(page.locator(".toolbar")).toBeVisible();
  expect(apart((await pose(page)).position, rest.position)).toBeLessThan(0.01);
  await page.locator("#btn-next").tap();
  await expect(page.locator(".caption p")).not.toHaveText("Free Look");
});

test("flying by touch into the Sun stops outside it", async ({ page }) => {
  await page.locator("#btn-fps").tap();
  await page.evaluate(() => {
    const { fakeCamera, fps, solarSystem } = (window as any).__solar;
    fakeCamera.position.setLength(solarSystem.Sun.baseRadius * 2);
    fps.setStick(0, 1);
  });
  await page.waitForTimeout(4000);
  const { distance, radius } = await page.evaluate(() => {
    const { fakeCamera, solarSystem } = (window as any).__solar;
    return { distance: fakeCamera.position.length(), radius: solarSystem.Sun.baseRadius };
  });
  expect(distance).toBeGreaterThan(radius * 1.2);
  expect(distance).toBeLessThan(radius * 1.8);
});

test("the tools and the strip sit at the bottom and leave the scene clear", async ({ page }) => {
  const tools = (await page.locator(".toolbar").boundingBox())!;
  const strip = (await page.locator(".strip").boundingBox())!;
  expect(tools.y + tools.height).toBe(780);
  expect(strip.y + strip.height).toBe(tools.y);
  expect(strip.y).toBeGreaterThan(660);
});

test("swiping while a planet is selected turns the view around it", async ({ page }) => {
  await page.evaluate(() => (window as any).__solar.focusOn("Saturn"));
  await expect(page.locator(".caption p")).toHaveText("Saturn");
  await page.waitForTimeout(500);

  // After every frame, note how far the drawn view points away from Saturn.
  await page.evaluate(() => {
    const w = window as any;
    const { camera, solarSystem, THREE } = w.__solar;
    const [eye, body, ahead] = [0, 0, 0].map(() => new THREE.Vector3());
    w.frames = [];
    const note = () => {
      camera.getWorldPosition(eye);
      solarSystem.Saturn.mesh.getWorldPosition(body).sub(eye);
      const turned = body.clone().normalize().toArray();
      w.frames.push({ off: camera.getWorldDirection(ahead).angleTo(body), turned });
      requestAnimationFrame(note);
    };
    requestAnimationFrame(note);
  });

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: x === undefined ? [] : [{ x, y: 450, id: 0 }],
    });
  await touch("touchStart", 320);
  for (let x = 310; x >= 80; x -= 10) await touch("touchMove", x);
  await touch("touchEnd");

  const frames: { off: number; turned: number[] }[] = await page.evaluate(() => (window as any).frames);
  expect(frames.length).toBeGreaterThan(5);
  expect(Math.max(...frames.map((f) => f.off))).toBeLessThan(0.02);
  // The swipe did turn the view.
  expect(apart(frames[0].turned, frames[frames.length - 1].turned)).toBeGreaterThan(0.3);
});

test("a place name far outside the screen does not stretch the page", async ({ page }) => {
  await page.evaluate(() => (window as any).__solar.focusOn("Mars"));
  await expect(page.locator("#label-layer .label").first()).toBeAttached();
  const width = await page.evaluate(() => {
    const label = document.querySelector<HTMLElement>("#label-layer .label")!;
    label.style.display = "";
    label.style.transform = "translate(3000px, 5000px)";
    return document.documentElement.scrollWidth;
  });
  expect(width).toBe(390);
});

/** Where the selected body is drawn, with its radius, in pixels. */
const drawn = (page: Page, name: string) =>
  page.evaluate((name) => {
    const { camera, solarSystem, getWorldScale, THREE } = (window as any).__solar;
    const { mesh, baseRadius } = solarSystem[name];
    const centre = mesh.getWorldPosition(new THREE.Vector3());
    const distance = centre.distanceTo(camera.getWorldPosition(new THREE.Vector3()));
    const pixels = innerHeight / 2 / Math.tan(((camera.fov / 2) * Math.PI) / 180);
    centre.project(camera);
    return {
      x: ((centre.x + 1) * innerWidth) / 2,
      y: ((1 - centre.y) * innerHeight) / 2,
      r: (baseRadius * getWorldScale(name) * pixels) / distance,
    };
  }, name);

test("the settings replace the facts card, and it comes back", async ({ page }) => {
  await page.evaluate(() => (window as any).__solar.goTo("Mars"));
  await expect(page.locator("#info-panel")).toBeVisible();
  await page.locator("#btn-settings").tap();
  await expect(page.locator(".lil-gui.lil-root")).toBeVisible();
  await expect(page.locator("#info-panel")).toBeHidden();
  await page.locator("#btn-settings-close").tap();
  await expect(page.locator("#info-panel")).toBeVisible();
});

test("the Free Look message goes away when the next flight starts", async ({ page }) => {
  await page.locator("#btn-fps").tap();
  await page.locator("#btn-fly-done").tap();
  await expect(page.locator("#app-toast")).toHaveClass(/show/);
  await expect(page.locator("#app-toast")).toContainText("Free Look");
  // Read at once, because the message also ends by itself after 5 seconds.
  const shown = await page.evaluate(() => {
    document.getElementById("btn-overview")!.click();
    return document.getElementById("app-toast")!.classList.contains("show");
  });
  expect(shown).toBe(false);
});

test.describe("on its side", () => {
  test.use({ viewport: { width: 750, height: 340 } });

  test("the facts card leaves the whole planet in view", async ({ page }) => {
    await page.evaluate(() => (window as any).__solar.goTo("Jupiter"));
    const card = page.locator("#info-panel");
    await expect(card).toBeVisible();
    await expect
      .poll(async () => {
        const box = (await card.boundingBox())!;
        const { x, r } = await drawn(page, "Jupiter");
        return x - r > box.x + box.width && x + r < 750;
      }, { timeout: 15_000 })
      .toBe(true);
  });
});

test.describe("on the smallest phones", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("the date and the arrows keep apart", async ({ page }) => {
    const date = (await page.locator("#sim-date").boundingBox())!;
    const arrow = (await page.locator("#btn-previous").boundingBox())!;
    const next = (await page.locator("#btn-next").boundingBox())!;
    expect(arrow.x - (date.x + date.width)).toBeGreaterThanOrEqual(8);
    expect(next.x + next.width).toBeLessThanOrEqual(320);
  });
});
