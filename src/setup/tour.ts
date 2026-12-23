import * as THREE from "three";
import type { SolarSystem } from "./solar-system";
import type { InfoPanel } from "./info-panel";

/** Bodies visited by the tour, in order. */
export const TOUR_SEQUENCE: string[] = [
  "Sun",
  "Mercury",
  "Venus",
  "Earth",
  "Moon",
  "Mars",
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
];

const FLIGHT_MS = 2200;
const DWELL_MS = 2500;
const UP = new THREE.Vector3(0, 1, 0);

export interface CinematicTourOptions {
  /** The driven camera. While flying it must be a child of the scene root. */
  camera: THREE.PerspectiveCamera;
  solarSystem: SolarSystem;
  infoPanel: InfoPanel;
  /** Move the camera to the scene root, keeping its place and direction. */
  beginFlight: () => void;
  /** World position the camera takes when it focuses `name`. */
  getArrivalPosition: (name: string, out: THREE.Vector3) => void;
  /** Focus a body (also places the camera at its arrival position). */
  focusOn: (name: string) => void;
  /** Leave the camera where it is, with no body focused. */
  holdPose: () => void;
}

/**
 * Cinematic tour: flies the camera along curved paths between bodies and
 * focuses each one for a moment. Any click, tap or Esc stops it.
 *
 * The main loop calls update() while isFlying() is true. Start and end points
 * are read again every frame because the bodies move during the flight.
 */
export class CinematicTour {
  private readonly options: CinematicTourOptions;
  private running = false;
  private flying = false;
  private index = 0;
  private startTime = 0;
  private dwellTimer = 0;

  private readonly from = new THREE.Vector3();
  private readonly control = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly fromQuaternion = new THREE.Quaternion();
  private readonly toQuaternion = new THREE.Quaternion();
  private readonly matrix = new THREE.Matrix4();

  constructor(options: CinematicTourOptions) {
    this.options = options;
    document.addEventListener("keydown", this.onKeyDown);
    // Capture phase, so a click on the scene stops the tour first.
    document.addEventListener("pointerdown", () => this.stop(), true);
  }

  start = (): void => {
    if (this.running) return;
    this.running = true;
    this.flyTo(0);
  };

  stop = (): void => {
    if (!this.running) return;
    const midFlight = this.flying;
    this.running = false;
    this.flying = false;
    window.clearTimeout(this.dwellTimer);
    if (midFlight) this.options.holdPose();
  };

  isRunning = (): boolean => this.running;

  isFlying = (): boolean => this.flying;

  /** Advance the flight. Called once per frame while isFlying() is true. */
  update = (nowMs: number): void => {
    const { camera, solarSystem, getArrivalPosition } = this.options;
    const name = TOUR_SEQUENCE[this.index];
    const progress = Math.min(1, (nowMs - this.startTime) / FLIGHT_MS);
    const eased = progress * progress * (3 - 2 * progress);

    solarSystem[name].mesh.getWorldPosition(this.target);
    getArrivalPosition(name, this.to);
    // Lift the middle of the path above the plane of the planets.
    this.control.copy(this.from).add(this.to).multiplyScalar(0.5);
    this.control.y += this.from.distanceTo(this.to) * 0.4;

    camera.position
      .copy(this.from)
      .multiplyScalar((1 - eased) * (1 - eased))
      .addScaledVector(this.control, 2 * (1 - eased) * eased)
      .addScaledVector(this.to, eased * eased);
    // Turn toward the target during the first half of the flight.
    this.matrix.lookAt(camera.position, this.target, UP);
    this.toQuaternion.setFromRotationMatrix(this.matrix);
    camera.quaternion.slerpQuaternions(
      this.fromQuaternion,
      this.toQuaternion,
      Math.min(1, eased * 2)
    );

    if (progress >= 1) this.arrive(name);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") this.stop();
  };

  private flyTo(index: number): void {
    if (index >= TOUR_SEQUENCE.length) {
      this.running = false;
      return;
    }
    this.index = index;
    this.options.infoPanel.close();
    this.options.beginFlight();
    this.from.copy(this.options.camera.position);
    this.fromQuaternion.copy(this.options.camera.quaternion);
    this.startTime = performance.now();
    this.flying = true;
  }

  private arrive(name: string): void {
    this.flying = false;
    this.options.focusOn(name);
    this.options.infoPanel.open(
      this.options.solarSystem[name].mesh.userData.body
    );
    this.dwellTimer = window.setTimeout(
      () => this.flyTo(this.index + 1),
      DWELL_MS
    );
  }
}
