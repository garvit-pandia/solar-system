import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass";
import { createEnvironmentMap } from "./setup/environment-map";
import { createStarfield } from "./setup/starfield";
import { createLights, LIGHT_SCALE } from "./setup/lights";
import {
  createSolarSystem,
  applyTrueScale,
  captureScaleState,
  applyScaleState,
  lerpScaleState,
  getWorldScale,
  TRUE_SCALE_VIEW_RANGE,
} from "./setup/solar-system";
import type { ScaleSnapshot } from "./setup/solar-system";
import {
  initialElapsedTime,
  simDateMsFromElapsed,
  MIN_ELAPSED,
  MAX_ELAPSED,
} from "./setup/ephemeris";
import { enableKTX2 } from "./setup/textures";
import {
  createGUI,
  options,
  simRate,
  applyPathVisibility,
  syncToolbar,
} from "./setup/gui";
import { LAYERS } from "./constants";
import { InfoPanel } from "./setup/info-panel";
import { Tutorial } from "./setup/tutorial";
import { HelpPanel } from "./setup/help-panel";
import { Body } from "./setup/planetary-object";
import { createAsteroidBelt, createKuiperBelt } from "./setup/asteroid-belt";
import { NavPalette } from "./setup/nav-palette";
import { Quiz } from "./setup/quiz";
import { CinematicTour } from "./setup/tour";
import { CameraFlight } from "./setup/flight";
import type { FlightGoal } from "./setup/flight";
import { BodyNames } from "./setup/body-names";
import { FreeRoam } from "./setup/fly";
import { FlyStick } from "./setup/fly-stick";
import { FreeCamera } from "./setup/free-camera";
import { PathFader } from "./setup/path-visibility";
import { Cinematic, hideToast, showToast } from "./setup/cinematic";
import { MotionTrails } from "./setup/trail";
import { createTelemetry, computeKmPerUnit } from "./setup/telemetry";
import { TimeTravel } from "./setup/time-travel";
import { EventScanner } from "./setup/events";
import { updateOrbitFlow } from "./setup/path";

THREE.ColorManagement.enabled = false;

const isEffectivelyVisible = (object: THREE.Object3D | null): boolean => {
  while (object) {
    if (!object.visible) return false;
    object = object.parent;
  }
  return true;
};

const findClickedBody = (hits: THREE.Intersection[]): Body | null => {
  for (const hit of hits) {
    let object: THREE.Object3D | null = hit.object;
    while (object) {
      const body = object.userData.body as Body | undefined;
      if (body) {
        // The raycaster ignores visibility — skip bodies hidden by a GUI
        // toggle (e.g. Show Moons off) and keep looking at the next hit.
        if (isEffectivelyVisible(object)) return body;
        break;
      }
      object = object.parent;
    }
  }
  return null;
};

// Canvas
const canvas = document.querySelector("canvas.webgl") as HTMLElement;

// Scene
const scene = new THREE.Scene();

// Environment map — kept for reflections; the background itself is now the
// procedural starfield.
scene.environment = createEnvironmentMap("./textures/environment");
scene.background = new THREE.Color(0x01030a);

// Procedural starfield + Milky Way band (replaces the flat background).
const starfield = createStarfield(scene);
// Upgrade to the real sky (HYG catalog + 88 constellation figures) when the
// data arrives; the procedural field stays as the offline fallback.
void starfield.loadRealSky();

// Lights
const [ambientLight, pointLight] = createLights();
scene.add(ambientLight, pointLight);

// Sizes
const sizes = {
  width: window.innerWidth,
  height: window.innerHeight,
};

window.addEventListener("resize", () => {
  // Update sizes
  sizes.width = window.innerWidth;
  sizes.height = window.innerHeight;

  // Update camera
  camera.aspect = sizes.width / sizes.height;
  camera.updateProjectionMatrix();
  fakeCamera.aspect = sizes.width / sizes.height;
  fakeCamera.updateProjectionMatrix();

  // Update renderers
  renderer.setSize(sizes.width, sizes.height);
  renderer.setPixelRatio(currentDPR);
  bloomComposer.setSize(sizes.width, sizes.height);
  // The bloom pass's internal mip chain is fixed at construction size —
  // rebuild it so the halo stays half-resolution relative to the window.
  rebuildBloom();
  labelRenderer.setSize(sizes.width, sizes.height);
});

/** The arrows go through the whole system, then the Sun and the planets. */
const step = (direction: 1 | -1): void => {
  if (fps.active) return;
  tour.stop();
  // From a moon outside the list, carry on from its planet.
  const { orbits } = solarSystem[options.focus];
  const listed = planetNames.includes(options.focus) || !orbits;
  const place = planetNames.indexOf(listed ? options.focus : orbits);
  const count = planetNames.length + 1; // the extra one is the whole system
  const next = ((overview ? 0 : place + 1) + direction + count) % count;
  if (next === 0) goToOverview();
  else goTo(planetNames[next - 1]);
};
document
  .getElementById("btn-previous")
  ?.addEventListener("click", () => step(-1));
document.getElementById("btn-next")?.addEventListener("click", () => step(1));
document.getElementById("btn-overview")?.addEventListener("click", () => {
  tour.stop();
  goToOverview();
});
window.addEventListener("keydown", (e) => {
  if (fps.active || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
  if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "ArrowRight") step(1);
  else if (e.key === "Home") {
    tour.stop();
    goToOverview();
  }
});

// Renderer — created BEFORE the solar system so the KTX2 support probe can
// run against the GL context before any body loads its textures.
const renderer = new THREE.WebGLRenderer({
  canvas: canvas,
  antialias: true,
});

renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
enableKTX2(renderer);

// Solar system
const [solarSystem, planetNames] = createSolarSystem(scene);

// The point light lives at the Sun's centre — if the Sun mesh cast
// shadows it would occlude every ray and black out the whole system.
solarSystem["Sun"].mesh.castShadow = false;

// Asteroid belt
const asteroidBelt = createAsteroidBelt(scene);

// Kuiper belt (icy outer belt, 30–50 AU)
const kuiperBelt = createKuiperBelt(scene);

const FAR_VIEW = 1000;
const FAR_TRUE_SCALE = 2_000_000;

const setCameraFar = (far: number) => {
  camera.far = far;
  camera.updateProjectionMatrix();
  fakeCamera.far = far;
  fakeCamera.updateProjectionMatrix();
};

const updateCameraLimits = (focusName: string) => {
  const object = solarSystem[focusName];
  const worldScale = options.trueScale ? getWorldScale(focusName) : 1;
  // The camera lives as a child of the focused body's mesh, so OrbitControls
  // sees LOCAL units. The mesh scale provides the world-space factor — the
  // local limits therefore stay valid in both scale modes.
  controls.minDistance = object.getMinDistance();
  // Scrolling out past a planet's limit leads to the whole system.
  if (options.trueScale) {
    controls.maxDistance = Math.max(50, TRUE_SCALE_VIEW_RANGE / worldScale);
  } else {
    controls.maxDistance = focusName === "Sun" ? 90 : 20;
  }
};

// When true-scale forces the planet orbit rings on as a reference grid,
// this remembers the user's choice so it can be restored on exit.
let savedPlanetPaths: boolean | null = null;

// ─── Camera mode state machine ────────────────────────────────────────────
// Three modes:
//   focused  — camera is a child of the focused body's mesh, OrbitControls
//              orbits around the body (the classic mode).
//   free roam — camera is a scene-root child, FreeRoam FPS flight drives it.
//   detached — "third mode": after exiting free roam the camera STAYS at the
//              scene root, exactly where it was, and the FreeCamera
//              controller provides drag-look + wheel-dolly. No planet is
//              selected; clicking a planet (or search/prev/next/tour)
//              returns to focused mode. Re-entering free roam continues
//              from the same pose — nothing moves.
let detached = false;
const captionEl = document.querySelector(".caption p") as HTMLElement;
const planetTooltip = document.getElementById("planet-tooltip") as HTMLElement;
const bodyNames = new BodyNames(solarSystem);

const setDetached = (value: boolean): void => {
  if (detached === value) return;
  detached = value;
  if (value) {
    freeCamera.enter();
    controls.enabled = false;
    solarSystem[options.focus].labels.hidePOI();
    infoPanel.close();
    captionEl.textContent = "Free Look";
  } else {
    freeCamera.exit();
    controls.enabled = true;
  }
};

// True-scale morph: the toggle ANIMATES scales, orbit distances and paths
// over ~1.6s (the Sun visibly swells, orbits stream outward) instead of
// snapping — the transition itself teaches the emptiness of space.
const scaleMorph = {
  active: false,
  t: 0,
  duration: 1.6,
  from: null as ScaleSnapshot | null,
  to: null as ScaleSnapshot | null,
  enabled: false,
};

const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const applyScaleMode = (enabled: boolean) => {
  // With no body focused the camera sits at a fixed place in the scene. The
  // Sun grows 65 times in True Scale and would swallow it, so go back to a
  // body first: a focused camera moves and scales with its body.
  if (fps.active) fps.exit();
  flight.finish();
  if (detached) focusOn(options.focus);
  // The trails were recorded at the old scale.
  trails.clear();
  // Morph the geometry FIRST: capture the start, let applyTrueScale compute
  // the targets, then reset the visuals to the start — tick() tweens them.
  // (Everything below — belts, bloom, far plane, ring visibility — flips
  // with the toggle immediately; only the geometry eases.)
  const from = captureScaleState(solarSystem);
  applyTrueScale(solarSystem, enabled);
  const to = captureScaleState(solarSystem);
  applyScaleState(solarSystem, from);
  asteroidBelt.setTrueScale(enabled);
  kuiperBelt.setTrueScale(enabled);
  // Fader config + parent-scale cache for the END state (worldScales now
  // describe the target; refreshed again when the tween finishes).
  pathFader.applyTrueScale(enabled);
  // The giant true-scale Sun blows out the bloom halo into a muddy blob —
  // tone the bloom down while true scale is active.
  bloomStrength = enabled ? 0.06 : 0.3;
  bloomPass.strength = bloomStrength;
  setCameraFar(enabled ? FAR_TRUE_SCALE : FAR_VIEW);
  if (enabled) {
    if (savedPlanetPaths === null) {
      savedPlanetPaths = options.showPlanetPaths;
      options.showPlanetPaths = true;
    }
  } else if (savedPlanetPaths !== null) {
    options.showPlanetPaths = savedPlanetPaths;
    savedPlanetPaths = null;
  }
  applyPathVisibility(solarSystem);
  syncToolbar(fakeCamera);
  scaleMorph.active = true;
  scaleMorph.t = 0;
  scaleMorph.from = from;
  scaleMorph.to = to;
  scaleMorph.enabled = enabled;
  updateCameraLimits(options.focus);
  // Snap the camera onto the focused body's orbit so the scale change is
  // immediately visible.
  getDaysidePosition(options.focus, fakeCamera.position);
  showToast(
    enabled
      ? "True Scale: the Sun is 109 times as wide as Earth"
      : "Back to Compressed Scale",
    3200
  );
};

// Land the focus camera on the DAYSIDE: the old fixed local offset ignored
// where the Sun was, so ~half of all focus jumps opened on the night side —
// a featureless black disc (Neptune looked "broken"). Aiming from the Sun
// through the body guarantees a lit view.
const focusAimPos = new THREE.Vector3();
const sunDirection = new THREE.Vector3();
const UP_Y = new THREE.Vector3(0, 1, 0);

/** The focused body carries this, and it carries the cameras. It undoes the
 * tilt of the body's axis, so dragging feels the same at every planet. */
const cameraAnchor = new THREE.Object3D();
const anchorQuaternion = new THREE.Quaternion();
const levelAnchor = (): void => {
  solarSystem[options.focus].mesh.getWorldQuaternion(anchorQuaternion);
  cameraAnchor.quaternion.copy(anchorQuaternion).invert();
};

/** Lit-side camera position for a body, measured from the body's centre. */
const getDaysidePosition = (name: string, out: THREE.Vector3): void => {
  const object = solarSystem[name];
  const minDistance = object.getMinDistance();
  object.mesh.getWorldPosition(sunDirection).negate();
  if (sunDirection.lengthSq() > 1e-9) {
    sunDirection.normalize();
  } else {
    // The Sun itself has no lit side.
    sunDirection.set(1, 0.33, 0).normalize();
  }
  out
    .copy(sunDirection)
    .multiplyScalar(minDistance * 1.3)
    .addScaledVector(UP_Y, minDistance * 0.45);
};

/** Attach the camera to a body at once, with no flight. */
const focusOn = (name: string): void => {
  setDetached(false);
  flight.cancel();
  setOverview(false);
  const previous = solarSystem[options.focus];
  const next = solarSystem[name];
  options.focus = name;
  next.mesh.add(cameraAnchor);
  // add() also takes the cameras off whatever they were attached to.
  cameraAnchor.add(fakeCamera, camera);
  levelAnchor();
  controls.enabled = true;
  controls.target.set(0, 0, 0);
  zoomGoal = 0;
  getDaysidePosition(name, fakeCamera.position);
  updateCameraLimits(name);
  pathFader.applyFocus(name);
  previous.labels.hidePOI();
  next.labels.showPOI();
  captionEl.textContent = name;
};

// ─── The whole system ────────────────────────────────────────────────────
// The opening view: the camera orbits the Sun from far enough away to see the
// planets. It is the same mode as looking at the Sun, only from further out.
let overview = false;

const setOverview = (value: boolean): void => {
  if (overview === value) return;
  overview = value;
  pathFader.overview = value;
  if (value) infoPanel.close();
  if (!detached) captionEl.textContent = value ? "Solar System" : "Sun";
};

const getOverviewPosition = (out: THREE.Vector3): void => {
  // A tall screen shows less to the sides, so stand further back.
  const distance = options.trueScale
    ? 60_000 / getWorldScale("Sun")
    : sizes.width < sizes.height
      ? 52
      : 34;
  out.set(-0.27, 0.42, 0.87).normalize().multiplyScalar(distance);
};

const placeOverview = (): void => {
  focusOn("Sun");
  getOverviewPosition(fakeCamera.position);
  setOverview(true);
};

// ─── Travel ──────────────────────────────────────────────────────────────
const FLIGHT_MS = 1500;
const touchOnly = window.matchMedia("(hover: none) and (pointer: coarse)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Free the cameras for a flight that will end at `name`. */
const takeOff = (name: string): void => {
  if (fps.active) fps.exit();
  if (detached) {
    detached = false;
    freeCamera.exit();
  }
  planetTooltip.style.display = "none";
  hideToast(); // it may describe the view that ends here
  solarSystem[options.focus].labels.hidePOI();
  detachCameras();
  controls.enabled = false;
  zoomGoal = 0;
  options.focus = name;
  pathFader.applyFocus(name);
};

const flyTo = (goal: FlightGoal, durationMs: number, land: () => void): void => {
  flight.start(goal, durationMs, land);
  if (reducedMotion.matches) flight.finish();
};

/** Fly to a body and open its card. Every way to pick a body ends here. */
const goTo = (
  name: string,
  durationMs = FLIGHT_MS,
  onArrive?: () => void
): void => {
  const object = solarSystem[name];
  const here = options.focus === name && !detached && !fps.active && !overview;
  if (here && !flight.active) {
    infoPanel.open(object.mesh.userData.body);
    onArrive?.();
    return;
  }
  takeOff(name);
  setOverview(false);
  captionEl.textContent = name;
  infoPanel.open(object.mesh.userData.body);
  flyTo(
    (position, target) => {
      object.mesh.getWorldPosition(target);
      getDaysidePosition(name, position);
      position.multiplyScalar(getWorldScale(name)).add(target);
    },
    durationMs,
    () => {
      focusOn(name);
      onArrive?.();
    }
  );
};

/** Fly back to the view of the whole system. */
const goToOverview = (): void => {
  takeOff("Sun");
  setOverview(true);
  infoPanel.close();
  captionEl.textContent = "Solar System";
  flyTo(
    (position, target) => {
      target.set(0, 0, 0);
      getOverviewPosition(position);
      position.multiplyScalar(getWorldScale("Sun"));
    },
    FLIGHT_MS,
    placeOverview
  );
};

/** Move the cameras to the scene root without changing what they show. */
const detachCameras = (): void => {
  if (fakeCamera.parent === scene) return;
  fakeCamera.updateWorldMatrix(true, false);
  const position = fakeCamera.getWorldPosition(new THREE.Vector3());
  const quaternion = fakeCamera.getWorldQuaternion(new THREE.Quaternion());
  scene.add(fakeCamera, camera);
  fakeCamera.position.copy(position);
  fakeCamera.quaternion.copy(quaternion);
  camera.position.copy(position);
  camera.quaternion.copy(quaternion);
};

// Camera. placeOverview() below sets the opening view.
const aspect = sizes.width / sizes.height;
const camera = new THREE.PerspectiveCamera(75, aspect, 0.1, FAR_VIEW);
scene.add(camera);

// Controls
const fakeCamera = camera.clone();
scene.add(fakeCamera);
const controls = new OrbitControls(fakeCamera, canvas);
// Own the target vector — do NOT alias a mesh's position (an alias makes
// controls.target.set() below mutate the Sun's real position).
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = solarSystem["Sun"].getMinDistance();
controls.maxDistance = 90;

const flight = new CameraFlight(fakeCamera);

// Smooth zoom for the wheel and trackpad. OrbitControls jumps one step per
// event, so this takes the wheel first and leaves it the two-finger pinch.
let zoomGoal = 0; // distance the camera glides to, 0 when it is at rest
canvas.addEventListener(
  "wheel",
  (e) => {
    // The view moves under the pointer, so a name shown there may be wrong.
    planetTooltip.style.display = "none";
    if (flight.active) e.preventDefault();
    if (!controls.enabled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const lines = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1;
    // Trackpad pinches arrive as small wheel steps with ctrlKey set.
    const delta = e.deltaY * lines * (e.ctrlKey ? 8 : 1);
    const start = zoomGoal || fakeCamera.position.length();
    // A slow frame can bundle several steps into one event.
    const next = start * Math.exp(Math.max(-400, Math.min(400, delta)) * 0.002);
    const { minDistance, maxDistance } = controls;
    if (
      next > maxDistance &&
      start > maxDistance * 0.99 &&
      options.focus !== "Sun" &&
      !options.trueScale
    ) {
      goToOverview();
      return;
    }
    zoomGoal = Math.max(minDistance, Math.min(maxDistance, next));
  },
  { capture: true, passive: false }
);
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") zoomGoal = 0;
});

/** One frame of the smooth zoom. */
const glideZoom = (dt: number): void => {
  if (!zoomGoal) return;
  const distance = fakeCamera.position.length();
  const next = distance + (zoomGoal - distance) * (1 - Math.exp(-dt * 10));
  fakeCamera.position.setLength(next);
  if (Math.abs(zoomGoal - next) < zoomGoal * 0.002) zoomGoal = 0;
};

// Panels cover the edges of the window, so aim the camera at the middle of the
// part that is left. Otherwise the facts card hides half of the planet.
const toolbarEl = document.querySelector(".toolbar") as HTMLElement;
const stripEl = document.querySelector(".strip") as HTMLElement;
const infoPanelEl = document.getElementById("info-panel") as HTMLElement;
const quizEl = document.getElementById("quiz-card") as HTMLElement;
const viewShift = new THREE.Vector2();
const viewShiftGoal = new THREE.Vector2();
let lastShiftCheck = 0;
const centreView = (nowMs: number, dt: number): void => {
  if (nowMs - lastShiftCheck > 100) {
    lastShiftCheck = nowMs;
    let left = 0;
    let right = 0;
    let top = 0;
    let bottom = 0;
    // The strip has no height while flying by touch.
    if (stripEl.offsetHeight && !document.body.classList.contains("cinematic")) {
      const phone = sizes.width <= 620;
      // On a small screen the settings or the quiz replace the facts card
      // (info-panel.scss).
      const small = sizes.width <= 900;
      const settings = small ? settingsEl.offsetHeight : 0;
      const quizOpen = small && quiz.isActive();
      const card = infoPanel.isOpen && !settings && !quizOpen;
      bottom = sizes.height - stripEl.offsetTop;
      if (phone) {
        top = settings;
        if (quizOpen) bottom += quizEl.offsetHeight;
        else if (card) bottom += infoPanelEl.offsetHeight;
      } else {
        left = toolbarEl.offsetWidth;
        if (quizOpen) right = quizEl.offsetWidth;
        else if (settings) right = settingsEl.offsetWidth;
        else if (card) left += infoPanelEl.offsetWidth;
      }
    }
    viewShiftGoal.set((left - right) / 2, (bottom - top) / 2);
  }
  if (viewShift.distanceTo(viewShiftGoal) > 0.1) {
    viewShift.lerp(viewShiftGoal, 1 - Math.exp(-dt * 7));
  } else if (fakeCamera.view?.fullWidth === sizes.width && fakeCamera.view.fullHeight === sizes.height) {
    return;
  }
  fakeCamera.setViewOffset(
    sizes.width,
    sizes.height,
    -viewShift.x,
    viewShift.y,
    sizes.width,
    sizes.height
  );
};

// Label renderer
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(sizes.width, sizes.height);
document.body.appendChild(labelRenderer.domElement);
// Named root so cinematic mode can fade the POI chips via CSS.
labelRenderer.domElement.id = "label-layer";

const renderScene = new RenderPass(scene, camera);

// Bloom renders at HALF resolution — its internal blur chain is built at
// construction size, so ~4× less fill-rate work for a visually identical
// soft halo. rebuildBloom() recreates it on window resize.
// UnrealBloomPass(resolution, strength, radius, threshold): threshold 1.05
// keeps planet whites (~1.0 max) clean while the HDR Sun (gain ~2.0) blooms.
// Newer three.js blurs wider, so half the old strength gives the same glow.
let bloomStrength = 0.3;
let bloomPass = new UnrealBloomPass(
  new THREE.Vector2(sizes.width / 2, sizes.height / 2),
  bloomStrength,
  0.35,
  1.05
);

const rebuildBloom = (): void => {
  bloomComposer.removePass(bloomPass);
  bloomPass.dispose();
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(sizes.width / 2, sizes.height / 2),
    bloomStrength,
    0.35,
    1.05
  );
  bloomComposer.addPass(bloomPass);
};

const bloomComposer = new EffectComposer(renderer);
bloomComposer.setSize(sizes.width, sizes.height);
bloomComposer.renderToScreen = true;
bloomComposer.addPass(renderScene);
bloomComposer.addPass(bloomPass);

// Cinematic mode + one-click screenshot (H toggles, P captures)
const cinematic = new Cinematic({
  composer: bloomComposer,
  canvas: canvas as HTMLCanvasElement,
  getFocus: () => options.focus,
});

// ─── Adaptive quality: pixel ratio follows the frame budget ─────────────
// Tracks a rolling 30-frame average; drops DPR a step when the frame time
// exceeds ~20 ms and raises it back when there is headroom. This keeps the
// view smooth on slower machines without a permanent quality loss.
const DPR_CAP = Math.min(window.devicePixelRatio || 1, 2);
let currentDPR = DPR_CAP;
let dprFrameCount = 0;
let dprFrameSum = 0;
let lastFrameMs = performance.now();
// Sticky hysteresis for the DPR adaptation: a change is only applied after
// TWO consecutive 30-frame windows agree on the direction. Every pixel-ratio
// change resizes the drawing buffer (a visible one-frame shimmer), and a
// borderline frame budget would otherwise oscillate the DPR back and forth
// while the user zooms.
let dprSticky = 0;

const applyDPR = (dpr: number): void => {
  if (dpr === currentDPR) return;
  currentDPR = dpr;
  renderer.setPixelRatio(dpr);
  renderer.setSize(sizes.width, sizes.height);
  bloomComposer.setPixelRatio(dpr);
};

const sampleFrameTime = (): void => {
  const now = performance.now();
  dprFrameSum += now - lastFrameMs;
  lastFrameMs = now;
  dprFrameCount++;
  if (dprFrameCount < 30) return;
  const avg = dprFrameSum / dprFrameCount;
  dprFrameSum = 0;
  dprFrameCount = 0;
  // Vote: -1 = frame budget exceeded (drop), +1 = headroom (raise), 0 = no
  // change. Two consecutive votes in the same direction flip the DPR.
  if (avg > 20 && currentDPR > 1) {
    dprSticky = Math.min(-1, dprSticky - 1);
  } else if (avg < 12 && currentDPR < DPR_CAP) {
    dprSticky = Math.max(1, dprSticky + 1);
  } else {
    dprSticky = 0;
  }
  if (dprSticky <= -2) {
    applyDPR(Math.max(1, currentDPR - 0.25));
    dprSticky = 0;
  } else if (dprSticky >= 2) {
    applyDPR(Math.min(DPR_CAP, currentDPR + 0.25));
    dprSticky = 0;
  }
};

// Planet info panel
const infoPanel = new InfoPanel();

// Sim-date HUD
const simDateEl = document.getElementById("sim-date") as HTMLElement;
let lastSimDateUpdate = 0;
const simDateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const formatSimDate = (date: Date): string => simDateFormat.format(date);

// Telemetry strip (distance / velocity / scale / sim rate) — shares the
// sim-date 500 ms throttle.
const telemetry = createTelemetry();
const telFocusPos = new THREE.Vector3();
const telCamPos = new THREE.Vector3();

// Quiz mode — answer by clicking the chips or the planets in the 3D scene
const quiz = new Quiz();
quiz.init();

// Cinematic auto-tour
const tour = new CinematicTour(goTo);
document.getElementById("btn-tour")?.addEventListener("click", () => {
  if (fps.active) fps.exit();
  // The tour flies in world coordinates, which conflicts with true-scale's
  // scaled local camera frame — fall back to view scale for the flight.
  if (options.trueScale) {
    applyScaleMode(false);
    options.trueScale = false;
  }
  tour.start();
});

// ─── What is near the camera in Free Roam and Free Look ──────────────────
const roamBodies = Object.entries(solarSystem).filter(
  ([, object]) => object.type !== "ring"
);
const nearest = { name: "Sun", gap: 0, radius: 1, centre: new THREE.Vector3() };
const roamPosition = new THREE.Vector3();

/** Find the body whose surface is closest to the camera. */
const findNearest = (): void => {
  nearest.gap = Infinity;
  for (const [name, object] of roamBodies) {
    if (!object.mesh.visible) continue;
    object.mesh.getWorldPosition(roamPosition);
    const radius = object.baseRadius * getWorldScale(name);
    const gap = roamPosition.distanceTo(fakeCamera.position) - radius;
    if (gap >= nearest.gap) continue;
    nearest.name = name;
    nearest.gap = gap;
    nearest.radius = radius;
    nearest.centre.copy(roamPosition);
  }
};

/** Closest a touch flight gets to a surface. */
const getClearance = (): number => Math.max(nearest.radius * 0.6, 0.15);

/** Keep a touch flight outside the bodies and inside the solar system. */
const keepInSpace = (): void => {
  const clearance = getClearance();
  if (nearest.gap < clearance) {
    fakeCamera.position
      .sub(nearest.centre)
      .setLength(nearest.radius + clearance)
      .add(nearest.centre);
  }
  fakeCamera.position.clampLength(0, options.trueScale ? 1_500_000 : 150);
};

// Free-roam first-person flight mode
const fps = new FreeRoam({
  camera: fakeCamera,
  canvas,
  // In detached mode the camera has no focus body — fall back to the Sun's
  // world scale so flight speed stays usable across the system.
  getWorldScale: () =>
    detached ? getWorldScale("Sun") : getWorldScale(options.focus),
  // Fast in open space and slow beside a body, because a thumb stick has no
  // speed control of its own.
  getStickSpeed: () => {
    const clearance = getClearance();
    const speed = Math.max(nearest.gap - clearance, clearance);
    return Math.min(speed, options.trueScale ? 100_000 : 25);
  },
  onEnter: () => {
    tour.stop();
    flight.cancel();
    setOverview(false);
    controls.enabled = false;
    canvas.style.cursor = "";
    document.getElementById("btn-fps")?.blur();
    freeCamera.exit();
    detachCameras();
    captionEl.textContent = "Free Roam";
    document.body.classList.add("fps-active");
    document.body.classList.remove("fps-locked");
    findNearest();
    if (touchOnly.matches) {
      showToast("Push the stick to fly. Drag anywhere else to look around.", 5000);
    }
    document
      .getElementById("btn-fps")
      ?.setAttribute("data-tooltip", "Exit free roam");
    if (!detached) {
      // The focus body is no longer the anchor — hide its POI labels and
      // close its facts card while flying.
      solarSystem[options.focus].labels.hidePOI();
      infoPanel.close();
    }
  },
  onExit: () => {
    flyStick.release();
    document.body.classList.remove("fps-active");
    document.body.classList.remove("fps-locked");
    document
      .getElementById("btn-fps")
      ?.setAttribute("data-tooltip", "Free Roam: fly with WASD and the mouse");
    // The camera stays EXACTLY where it is — no re-parenting, no re-aiming,
    // no snapping to a planet. Free roam is deselected; the free camera
    // ("third mode") takes over from this very pose. Re-entering free roam
    // later continues from the same place.
    setDetached(true);
    // setDetached no-ops when free roam was entered FROM detached (the flag
    // never left) — re-arm the controller so drag-look + dolly always work
    // after a flight.
    freeCamera.enter();
    captionEl.textContent = "Free Look";
    window.setTimeout(() => {
      if (detached && !fps.active) {
        showToast(
          touchOnly.matches
            ? "Free Look. Tap a planet or an arrow to travel again."
            : "Free Look. Click a planet or press an arrow to travel again.",
          5000
        );
      }
    });
  },
});
fps.attach();
const flyStick = new FlyStick(fps.setStick);
document.getElementById("btn-fly-done")?.addEventListener("click", fps.exit);

// Third mode: detached free camera (drag-look + wheel-dolly) after free roam.
const freeCamera = new FreeCamera({
  camera: fakeCamera,
  canvas,
  scene,
  getZoomLimits: () =>
    options.trueScale
      ? { min: 2, max: TRUE_SCALE_VIEW_RANGE * 1.2 }
      : { min: 0.05, max: 500 },
});
freeCamera.attach();

// Orbit-ring declutter: rank + distance fading, focus beacon.
const pathFader = new PathFader({
  solarSystem,
  getWorldScale,
  getFocus: () => options.focus,
});
const pathFaderCameraPos = new THREE.Vector3();

// Fading comet-tail trails behind every planet & dwarf planet (world space).
const trails = new MotionTrails(solarSystem, getWorldScale);
trails.attachTo(scene);
placeOverview();

document.getElementById("btn-fps")?.addEventListener("click", () => {
  if (fps.active) {
    fps.exit();
  } else {
    fps.enter();
  }
});

// First-visit tutorial — show only after the loading screen is dismissed
const tutorial = new Tutorial();
window.addEventListener(
  "loading-dismissed",
  () => tutorial.init(),
  { once: true }
);

// Help panel (features & controls reference)
new HelpPanel();

// Click a planet to focus it and view its facts
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pointerDown = new THREE.Vector2();
const screenPos = new THREE.Vector3();

/** How far a click may miss a small body and still count, in pixels. */
const PICK_SLOP_MOUSE = 6;
const PICK_SLOP_TOUCH = 28;

/** The body under a screen point, or the nearest one within `slop` pixels. */
const pickBody = (x: number, y: number, slop: number): Body | null => {
  const named = bodyNames.at(x, y, slop / 2);
  if (named) return named;
  pointer.x = (x / sizes.width) * 2 - 1;
  pointer.y = -(y / sizes.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = findClickedBody(raycaster.intersectObjects(scene.children, true));
  if (hit) return hit;

  let nearest: Body | null = null;
  let nearestDistance = slop;
  for (const object of Object.values(solarSystem)) {
    if (object.type === "ring" || !isEffectivelyVisible(object.mesh)) continue;
    object.mesh.getWorldPosition(screenPos).project(camera);
    if (screenPos.z > 1) continue; // behind the camera
    const distance = Math.hypot(
      ((screenPos.x - pointer.x) * sizes.width) / 2,
      ((screenPos.y - pointer.y) * sizes.height) / 2
    );
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = object.mesh.userData.body as Body;
    }
  }
  return nearest;
};

// Fingers on the canvas. A pinch must never end as a tap on a planet.
let pointersDown = 0;
let wasPinch = false;

canvas.addEventListener("pointerdown", (e) => {
  if (e.isPrimary) {
    pointersDown = 0;
    wasPinch = false;
    pointerDown.set(e.clientX, e.clientY);
  }
  pointersDown++;
  if (pointersDown > 1) wasPinch = true;
});

canvas.addEventListener("pointerup", (e) => {
  if (fps.active) return; // flying: no planet picking
  if (wasPinch || !e.isPrimary) return;
  const touch = e.pointerType === "touch";
  const moved = Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y);
  if (moved > (touch ? 12 : 6)) return;
  const body = pickBody(
    e.clientX,
    e.clientY,
    touch ? PICK_SLOP_TOUCH : PICK_SLOP_MOUSE
  );
  if (quiz.isActive()) {
    quiz.handlePlanetClick(body);
    return;
  }
  if (body) {
    goTo(body.name);
  } else {
    infoPanel.close();
  }
});

// Hover a planet to reveal its name
let pointerIsDown = false;
let lastHoverCheck = 0;

canvas.addEventListener("pointerdown", () => {
  pointerIsDown = true;
});

canvas.addEventListener("pointerup", () => {
  pointerIsDown = false;
});

canvas.addEventListener("pointermove", (e) => {
  if (fps.active || pointerIsDown || e.pointerType === "touch") return;
  const now = performance.now();
  if (now - lastHoverCheck < 50) return;
  lastHoverCheck = now;
  const body = pickBody(e.clientX, e.clientY, PICK_SLOP_MOUSE);
  canvas.style.cursor = body ? "pointer" : "";
  if (body && !bodyNames.isShown(body.name)) {
    planetTooltip.textContent = body.name;
    planetTooltip.style.display = "block";
    // Keep the chip on-screen near the right edge (it opens to the right).
    planetTooltip.style.left = `${Math.min(e.clientX, sizes.width - 140)}px`;
    planetTooltip.style.top = `${e.clientY}px`;
  } else {
    planetTooltip.style.display = "none";
  }
});

canvas.addEventListener("pointerleave", () => {
  planetTooltip.style.display = "none";
});

// Animate
const timer = new THREE.Timer();
// Ignore the time spent in a hidden tab.
timer.connect(document);
// Seed the clock with the real current date — the ephemeris places every
// planet at its REAL position for TODAY (Keplerian elements), so the
// sim-date HUD must also start at today to describe the same instant.
let elapsedTime = initialElapsedTime;

// Date travel — clicking the sim-date chip opens the picker; jumping
// rewrites the sim clock (planets re-solve on the next tick) and clears
// the motion trails, which span the old timeline.
const timeTravel = new TimeTravel({
  getElapsed: () => elapsedTime,
  setElapsed: (elapsed) => {
    elapsedTime = elapsed;
    trails.clear();
  },
});

// Alignments, conjunctions and eclipses. "View" flies to the body.
const eventScanner = new EventScanner({
  getElapsed: () => elapsedTime,
  onSelect: (name) => {
    goTo(name);
  },
});

fakeCamera.layers.enable(LAYERS.POILabel);

// GUI
createGUI(solarSystem, fakeCamera, asteroidBelt, kuiperBelt, applyScaleMode);
const settingsEl = document.querySelector(".lil-gui.lil-root") as HTMLElement;

// Search & quick-nav palette (Ctrl+K / magnifier / number keys)
const palette = new NavPalette({
  bodies: Object.values(solarSystem).map((object) => {
    const body = object.mesh.userData.body as Body;
    return { name: body.name, type: body.type, category: body.category };
  }),
  shortcuts: planetNames,
  onSelect: (name: string) => {
    tour.stop();
    goTo(name);
  },
});

// Debug hook for automated verification (dev builds only)
if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
  (window as unknown as { __solar?: unknown }).__solar = {
    THREE,
    scene,
    camera,
    fakeCamera,
    controls,
    solarSystem,
    options,
    infoPanel,
    quiz,
    tour,
    fps,
    freeCamera,
    pathFader,
    pathFaderCameraPos,
    getDetached: () => detached,
    isFlying: () => flight.active,
    goTo,
    goToOverview,
    bodyNames,
    getElapsed: () => elapsedTime,
    applyScaleMode,
    focusOn,
    starfield,
    palette,
    asteroidBelt,
    kuiperBelt,
    renderer,
    bloomComposer,
    applyTrueScale,
    getWorldScale,
    cinematic,
    trails,
    telemetry,
    timeTravel,
    eventScanner,
  };
}

(function tick() {
  // Clamp the raw delta so a background tab (huge delta on return) or a
  // frame hitch cannot teleport the simulation date and planet positions.
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  // Pausing stops the simulation only. The camera, transitions and fades
  // keep running on dt.
  if (options.clock) {
    const next = elapsedTime + dt * simRate();
    elapsedTime = Math.min(MAX_ELAPSED, Math.max(MIN_ELAPSED, next));
    if (elapsedTime !== next) {
      options.clock = false;
      showToast("Paused. Planet positions are only accurate from 1800 to 2050", 5000);
    }
  }

  // Smooth ambient transitions toward the current target (toolbar preset
  // or GUI slider).
  const ambientTarget = options.ambient * LIGHT_SCALE;
  if (ambientLight.intensity !== ambientTarget) {
    ambientLight.intensity +=
      (ambientTarget - ambientLight.intensity) * Math.min(1, dt * 6);
  }

  // True-scale morph tween (see applyScaleMode).
  if (scaleMorph.active && scaleMorph.from && scaleMorph.to) {
    scaleMorph.t = Math.min(1, scaleMorph.t + dt / scaleMorph.duration);
    lerpScaleState(
      solarSystem,
      scaleMorph.from,
      scaleMorph.to,
      easeInOutCubic(scaleMorph.t)
    );
    if (scaleMorph.t >= 1) {
      scaleMorph.active = false;
      applyScaleState(solarSystem, scaleMorph.to);
      pathFader.applyTrueScale(scaleMorph.enabled);
      updateCameraLimits(options.focus);
      trails.clear();
    }
  }

  // Keep the star shell centered on the camera (stars "at infinity").
  starfield.update(
    fakeCamera,
    camera,
    performance.now(),
    renderer.getPixelRatio()
  );

  asteroidBelt.tick(elapsedTime);
  kuiperBelt.tick(elapsedTime);

  // Update the solar system objects
  for (const object of Object.values(solarSystem)) {
    object.tick(elapsedTime);
  }

  // With no body in focus, show every orbit and name, as in the opening view.
  const roaming = fps.active || detached;
  if (roaming) findNearest();
  pathFader.overview = overview || roaming;

  // Orbit-ring declutter: fade paths by rank + distance, keep the focus
  // body's ring as the beacon.
  pathFader.update(fakeCamera.getWorldPosition(pathFaderCameraPos));

  // Animate the orbit-ring dash drift (travel-direction flow) and record
  // the motion trails' new world positions.
  updateOrbitFlow(elapsedTime);
  trails.setEnabled(options.showTrails);
  trails.update();
  starfield.setConstellationsVisible(options.showConstellations);

  // Update sim date HUD (throttled).
  // The clock is seeded to the real current date (see initialElapsedTime) —
  // the same instant the Keplerian solver places the planets at — so the HUD
  // date and the sky always agree. At ×1 speed one real second = 8 simulated
  // hours, so a 365-day Earth year takes 1095 real seconds.
  const nowMs = performance.now();
  eventScanner.update(nowMs);
  if (nowMs - lastSimDateUpdate > 500) {
    lastSimDateUpdate = nowMs;
    const simDate = new Date(simDateMsFromElapsed(elapsedTime));
    simDateEl.textContent = `${formatSimDate(simDate)} UTC`;

    // Telemetry readout — camera→focus distance (calibrated to km at the
    // focus body's own heliocentric ratio in view mode; exact in true
    // scale), mean orbital velocity from planets.json, on-screen scale.
    const focusObject = solarSystem[options.focus];
    focusObject.mesh.getWorldPosition(telFocusPos);
    camera.getWorldPosition(telCamPos);
    const kmPerUnit = computeKmPerUnit(
      options.focus,
      options.trueScale,
      solarSystem
    );
    const focusBodyData = focusObject.mesh.userData.body as Body;
    const velocityKmS =
      focusBodyData.period > 0 && focusBodyData.distance
        ? (2 * Math.PI * focusBodyData.distance * 1e6) /
          (focusBodyData.period * 86400)
        : NaN;
    telemetry.update({
      worldDistance: telCamPos.distanceTo(telFocusPos),
      kmPerUnit,
      viewportHeight: sizes.height,
      fovDeg: camera.fov,
      orbitalVelocityKmS: velocityKmS,
    });
  }

  // Free-roam flight or the detached free camera drive the fake camera
  // directly; OrbitControls only runs in focused mode (its clamps would
  // fight unconstrained flight, and it has no pivot in detached mode).
  if (fps.active) {
    fps.update(dt);
    if (fps.touch) keepInSpace();
    // Live flight-speed HUD (compact title readout).
    const speedEl = document.getElementById("fps-speed-value");
    if (speedEl) {
      speedEl.textContent = `${Math.round(fps.getSpeed())} u/s`;
    }
  } else if (flight.active) {
    flight.update(performance.now());
  } else if (detached) {
    freeCamera.update(dt);
  }

  levelAnchor();

  // Update controls (skipped during free-roam and detached — see above)
  if (!fps.active && !detached && !flight.active) {
    glideZoom(dt);
    controls.update();
    if (options.focus === "Sun") {
      const limit = options.trueScale ? 20_000 / getWorldScale("Sun") : 14;
      setOverview(fakeCamera.position.length() > limit);
    }
    // OrbitControls' lookAt() treats its target as a WORLD-space point, but
    // in focused mode the camera lives in the focused body's LOCAL frame —
    // with target (0,0,0) it would aim at the Sun instead of the planet.
    // Re-aim at the body's world centre (lookAt converts back into the
    // parent frame itself). OrbitControls also aims on every drag event, so
    // this must happen before the render camera is copied below, or the view
    // jumps to the Sun while a finger moves.
    solarSystem[options.focus].mesh.getWorldPosition(focusAimPos);
    fakeCamera.lookAt(focusAimPos);
  }

  centreView(nowMs, dt);
  camera.copy(fakeCamera);
  // Three-version-proof layer sync: copy() copies position/rotation but not
  // the layer mask, so the rendered camera must mirror fakeCamera's layers.
  camera.layers.mask = fakeCamera.layers.mask;

  // Update labels
  const currentBody = solarSystem[options.focus];
  currentBody.labels.update(fakeCamera);

  // Render
  bloomComposer.render();
  labelRenderer.render(scene, camera);
  bodyNames.update(
    camera,
    roaming ? nearest.name : options.focus,
    overview || roaming,
    options.showLabels,
    sizes.width,
    sizes.height
  );

  // Adaptive pixel ratio — one rolling sample per frame.
  sampleFrameTime();

  // Call tick again on the next frame
  window.requestAnimationFrame(tick);
})();
