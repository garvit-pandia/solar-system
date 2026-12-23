import type { Page } from "@playwright/test";

/**
 * Load the app, pass the loading screen and wait for the opening view.
 *
 * Texture files are blocked: a texture that fails still counts as loaded, and
 * without them the software renderer starts in about 1 second, not 15. The
 * smoke test loads the real files.
 */
export const startApp = async (page: Page): Promise<void> => {
  await page.addInitScript(() =>
    localStorage.setItem("solar-coach-seen", '{"drag":true}')
  );
  await page.route(/\/textures\//, (route) => route.abort());
  await page.goto("./");
  await page.waitForFunction(
    () => document.getElementById("loader-percentage")?.textContent?.trim() === "100%",
    null,
    { timeout: 45_000 }
  );
  await page.locator("#loading").click();
  await page.waitForFunction(() => (window as any).__solar?.getDetached());
};

/** Distance from the camera to the Sun's centre, in scene units. */
export const cameraToSun = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { fakeCamera, THREE } = (window as any).__solar;
    return fakeCamera.getWorldPosition(new THREE.Vector3()).length();
  });

/** A row of the settings panel, by its visible name. */
export const setting = (page: Page, name: string) =>
  page.locator(".lil-controller", {
    has: page.getByText(name, { exact: true }),
  });
