import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);

/** Writes where the camera should end up and what it should look at. Called
 * every frame, because the bodies move during a flight. */
export type FlightGoal = (position: THREE.Vector3, target: THREE.Vector3) => void;

/**
 * Flies the camera along a curve from its current pose to a goal, so a visitor
 * sees where they are going. The camera must be a child of the scene root.
 */
export class CameraFlight {
  active = false;

  private readonly camera: THREE.PerspectiveCamera;
  private goal: FlightGoal = () => {};
  private onArrive: () => void = () => {};
  private startTime = 0;
  private duration = 1;

  private readonly from = new THREE.Vector3();
  private readonly control = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly fromQuaternion = new THREE.Quaternion();
  private readonly toQuaternion = new THREE.Quaternion();
  private readonly matrix = new THREE.Matrix4();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  start(goal: FlightGoal, durationMs: number, onArrive: () => void): void {
    this.goal = goal;
    this.onArrive = onArrive;
    this.duration = durationMs;
    this.from.copy(this.camera.position);
    this.fromQuaternion.copy(this.camera.quaternion);
    this.startTime = performance.now();
    this.active = true;
  }

  /** Stop without arriving. */
  cancel(): void {
    this.active = false;
  }

  /** Go straight to the end. */
  finish(): void {
    if (!this.active) return;
    this.active = false;
    this.onArrive();
  }

  update(nowMs: number): void {
    if (!this.active) return;
    const progress = Math.min(1, (nowMs - this.startTime) / this.duration);
    if (progress >= 1) {
      this.finish();
      return;
    }
    const eased = progress * progress * (3 - 2 * progress);
    this.goal(this.to, this.target);
    // Lift the middle of the path, to clear the Sun and the planets.
    this.control.copy(this.from).add(this.to).multiplyScalar(0.5);
    this.control.y += this.from.distanceTo(this.to) * 0.3;

    this.camera.position
      .copy(this.from)
      .multiplyScalar((1 - eased) * (1 - eased))
      .addScaledVector(this.control, 2 * (1 - eased) * eased)
      .addScaledVector(this.to, eased * eased);
    // Turn toward the target during the first half.
    this.matrix.lookAt(this.camera.position, this.target, UP);
    this.toQuaternion.setFromRotationMatrix(this.matrix);
    this.camera.quaternion.slerpQuaternions(
      this.fromQuaternion,
      this.toQuaternion,
      Math.min(1, eased * 2)
    );
  }
}
