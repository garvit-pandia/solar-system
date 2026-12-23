import GUI from "lil-gui";
import { SolarSystem } from "./solar-system";
import { InstancedBelt } from "./asteroid-belt";
import { LAYERS } from "../constants";
import * as THREE from "three";

/** Ambient intensity in "day" mode (toolbar toggle on). */
export const AMBIENT_BRIGHT = 0.32;
/** Ambient intensity in "night" mode (toolbar toggle off). */
export const AMBIENT_DIM = 0.06;

export const options = {
  // Display toggles (toolbar)
  showPlanetPaths: true,
  showMoonPaths: true,
  showLabels: true,
  ambientOn: true,
  // Ambient intensity target (0–1); the tick loop lerps the light toward it.
  ambient: AMBIENT_BRIGHT,
  // Simulation controls (GUI panel)
  showMoons: true,
  focus: "Sun",
  clock: true,
  speed: 0.125,
  reverse: false,
  speedPreset: "×0.125",
  trueScale: false,
  showBelt: false,
  showKuiper: false,
  // Fading comet-tail trails behind planets & dwarfs (trail.ts)
  showTrails: true,
  // 88 IAU constellation figures over the real star sky (starfield.ts)
  showConstellations: false,
};

/** Signed simulation rate: the speed slider's value, negative in reverse. */
export const simRate = (): number =>
  options.reverse ? -options.speed : options.speed;

/** Remembered day-mode level, so the toolbar toggle returns to the user's
 *  last slider position instead of a hardcoded value. */
let ambientDayLevel = AMBIENT_BRIGHT;

const SPEED_PRESETS: Record<string, number> = {
  "×0.125": 0.125,
  "×1": 1,
  "×10": 10,
  "×100": 100,
};

/**
 * Apply the current orbit-ring visibility to every body's path.
 *
 * Rings are grouped by what the body orbits: planets and dwarf planets
 * orbit the Sun (one toggle), moons orbit their host body (another toggle).
 * Rings (e.g. Saturn's) are skipped — they have no orbit path.
 */
export const applyPathVisibility = (solarSystem: SolarSystem): void => {
  for (const name in solarSystem) {
    const object = solarSystem[name];
    if (!object.path) continue;
    const isPlanetPath = object.orbits === "Sun";
    object.path.visible = isPlanetPath
      ? options.showPlanetPaths
      : options.showMoonPaths;
  }
};

/** Reflect the current option state on the toolbar toggle buttons. Pass the
 * camera (used to reconcile the POI-label layer) when called outside the
 * click handler; the handler will have already done it itself. */
export const syncToolbar = (camera?: THREE.Camera | null): void => {
  const setPressed = (id: string, on: boolean) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.setAttribute("aria-pressed", String(on));
    el.classList.toggle("is-active", on);
  };
  setPressed("btn-planet-paths", options.showPlanetPaths);
  setPressed("btn-moon-paths", options.showMoonPaths);
  setPressed("btn-ambient", options.ambientOn);
  setPressed("btn-labels", options.showLabels);
  if (camera) syncLabelLayers(camera);
};

/**
 * Set the camera's POI-label layer explicitly from `options.showLabels`.
 * Always read from the options object (not a cached boolean) so the layers
 * mask never drifts out of sync with the toolbar state.
 */
export const syncLabelLayers = (camera: THREE.Camera | null): void => {
  if (!camera) return;
  if (options.showLabels) camera.layers.enable(LAYERS.POILabel);
  else camera.layers.disable(LAYERS.POILabel);
};

export const createGUI = (
  solarSystem: SolarSystem,
  camera: THREE.Camera,
  belt: InstancedBelt | null,
  kuiperBelt: InstancedBelt | null,
  onTrueScale: (value: boolean) => void
) => {
  // Touch sizes come from gui.scss. The library types this flag as a number.
  const gui = new GUI({ touchStyles: 0 });
  gui.title("Settings");
  gui.$title.tabIndex = -1; // a heading, closed by the button beside it

  const time = gui.addFolder("Time");
  time.add(options, "clock").name("Run").listen();
  time.add(options, "reverse").name("Reverse Time");
  time
    .add(options, "speedPreset", Object.keys(SPEED_PRESETS))
    .name("Speed Preset")
    .onChange((preset: string) => {
      options.speed = SPEED_PRESETS[preset] ?? 0.125;
      speedController.updateDisplay();
    });
  const speedController = time
    .add(options, "speed", 0.05, 200, 0.05)
    .name("Speed");

  const view = gui.addFolder("View");
  view
    .add(options, "trueScale")
    .name("True Scale")
    .listen()
    .onChange((value: boolean) => onTrueScale(value));
  // The toolbar button switches this same value between day and night.
  view
    .add(options, "ambient", 0, 1, 0.01)
    .name("Ambient Intensity")
    .onChange((value: number) => {
      ambientDayLevel = value;
      options.ambientOn = value > 0.1;
      syncToolbar();
    });

  const show = gui.addFolder("Show");
  show
    .add(options, "showMoons")
    .name("Show Moons")
    .onChange((value: boolean) => {
      for (const name in solarSystem) {
        const object = solarSystem[name];
        if (object.type === "moon") {
          object.mesh.visible = value;
          // CSS2D labels ignore ancestor visibility — hide the moon's POI
          // chips too, or they float over empty space.
          object.labels.hidePOI();
        }
      }
      // Reveal the focused moon's chips again when moons come back.
      if (value && solarSystem[options.focus]?.type === "moon") {
        solarSystem[options.focus].labels.showPOI();
      }
    });
  show.add(options, "showTrails").name("Motion Trails");
  show.add(options, "showConstellations").name("Constellations");
  if (belt) {
    show
      .add(options, "showBelt")
      .name("Asteroid Belt")
      .onChange((value: boolean) => {
        belt.mesh.visible = value;
      });
  }
  if (kuiperBelt) {
    show
      .add(options, "showKuiper")
      .name("Kuiper Belt")
      .onChange((value: boolean) => {
        kuiperBelt.mesh.visible = value;
      });
  }

  const settingsButton = document.getElementById("btn-settings");
  const showSettings = (open: boolean): void => {
    gui.show(open);
    settingsButton?.classList.toggle("is-active", open);
    document.body.classList.toggle("settings-open", open);
    settingsButton?.setAttribute("aria-expanded", String(open));
  };
  showSettings(false);

  const closeButton = document
    .getElementById("btn-info-close")
    ?.cloneNode(true) as HTMLElement | undefined;
  if (closeButton) {
    closeButton.id = "btn-settings-close";
    closeButton.setAttribute("aria-label", "Close settings");
    closeButton.addEventListener("click", () => {
      showSettings(false);
      settingsButton?.focus();
    });
    gui.domElement.appendChild(closeButton);
  }

  // --- Toolbar wiring -------------------------------------------------

  // Orbit rings of the planets & dwarf planets around the Sun
  document.getElementById("btn-planet-paths")?.addEventListener("click", () => {
    options.showPlanetPaths = !options.showPlanetPaths;
    applyPathVisibility(solarSystem);
    syncToolbar();
  });

  // Orbit rings of the moons around their host planets
  document.getElementById("btn-moon-paths")?.addEventListener("click", () => {
    options.showMoonPaths = !options.showMoonPaths;
    applyPathVisibility(solarSystem);
    syncToolbar();
  });

  // Ambient day/night toggle (toolbar). The actual intensity animates
  // smoothly in the main loop's tick toward options.ambient.
  document.getElementById("btn-ambient")?.addEventListener("click", () => {
    if (options.ambientOn) {
      // → night: dim to the night level
      options.ambient = AMBIENT_DIM;
      options.ambientOn = false;
    } else {
      // → day: back to the user's last day level (slider position)
      options.ambient = ambientDayLevel;
      options.ambientOn = true;
    }
    syncToolbar();
  });

  // Points of interest. The camera passed in is the fakeCamera — toggling
  // it propagates to the render camera via the per-frame copy() (which
  // copies layers). Toggling the render camera alone would be overwritten.
  document.getElementById("btn-labels")?.addEventListener("click", () => {
    options.showLabels = !options.showLabels;
    // Authoritative sync: always derive the layer state from
    // options.showLabels (enable on, disable off) so we can't end up out
    // of step with the options object on rapid double-clicks.
    syncLabelLayers(camera);
    syncToolbar();
  });

  // Toggle GUI panel
  settingsButton?.addEventListener("click", () => showSettings(gui._hidden));

  // Tool rail expand/collapse — collapsed shows icons only (tooltips carry
  // the names), expanded shows icon + name rows. State persists.
  const toolbar = document.querySelector(".toolbar");
  const railToggle = document.getElementById("btn-rail-toggle");
  const RAIL_KEY = "solar-rail-expanded";

  const applyRailExpanded = (expanded: boolean): void => {
    toolbar?.classList.toggle("expanded", expanded);
    document.body.classList.toggle("rail-expanded", expanded);
    if (railToggle) {
      railToggle.setAttribute("aria-expanded", String(expanded));
      railToggle.setAttribute("aria-label", expanded ? "Collapse menu" : "Expand menu");
      const label = railToggle.querySelector(".tool-label");
      if (label) label.textContent = expanded ? "Collapse menu" : "Expand menu";
    }
    try {
      localStorage.setItem(RAIL_KEY, String(expanded));
    } catch {
      /* private mode — session-only */
    }
  };

  try {
    applyRailExpanded(localStorage.getItem(RAIL_KEY) === "true");
  } catch {
    /* default collapsed */
  }

  railToggle?.addEventListener("click", () => {
    applyRailExpanded(!toolbar?.classList.contains("expanded"));
  });

  // Clicking the empty rail surface (or a separator) also expands it —
  // collapsed icons alone don't say what they do.
  toolbar?.addEventListener("click", (e) => {
    if (toolbar.classList.contains("expanded")) return;
    const target = e.target as HTMLElement;
    if (target.closest(".tool-btn")) return;
    applyRailExpanded(true);
  });

  applyPathVisibility(solarSystem);
  // Pass the camera so the boot-time sync pushes the POI-label layer state
  // onto the fakeCamera (and through copy() to the render camera).
  syncToolbar(camera);
};
