import * as THREE from "three";
import { TOUCH_SENSITIVITY } from "./fly";

const PITCH_LIMIT = Math.PI / 2 - 0.01;
const LOOK_SENSITIVITY = 0.0022;
const ZOOM_STEP = 1.25;
/** Zoom lerp rate — wheel zoom eases instead of stepping. */
const ZOOM_SMOOTH = 10;
/**
 * Anchor refresh threshold (fraction of the anchor value). When the settled
 * zoom target has moved further than this from the anchor, the anchor re-bases
 * (without a probe) in update(). ~8× from either side.
 */
const DOLLY_SETTLE_FACTOR = 8;

const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v));

export interface FreeCameraOptions {
  camera: THREE.PerspectiveCamera;
  canvas: HTMLElement;
  /** Scene used to raycast the zoom baseline (the nearest body ahead). */
  scene: THREE.Scene;
  /** Zoom range in world units (mode-aware — called per wheel event). */
  getZoomLimits: () => { min: number; max: number };
}

/**
 * The "third mode" — a detached free camera.
 *
 * After exiting free roam the camera stays EXACTLY where it is (scene-root
 * child, same pose — nothing is re-parented or re-aimed). This controller
 * is then the idle interaction: drag to look around (same sensitivity as
 * free-roam flight), wheel to dolly along the view axis. Clicking a planet
 * (or search / prev / next / tour) hands control back to the focused orbit
 * mode; re-entering free roam continues from the same pose seamlessly.
 * On touch screens one finger looks around and two fingers pinch to zoom.
 *
 * No OrbitControls here — no pivot point, so nothing can yank the camera.
 * Zero per-frame allocations.
 */
export class FreeCamera {
  active = false;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly getZoomLimits: () => { min: number; max: number };

  private yaw = 0;
  private pitch = 0;
  /**
   * Zoom state = the camera's CURRENT distance to what's ahead (world
   * units, re-probed on every wheel event). A smaller value means closer.
   */
  private zoom = 30;
  private zoomTarget = 30;
  /**
   * True when zoom/zoomTarget describe a FRESH probe of what's ahead. While
   * a dolly animation is in flight the probe is stale on arrival — re-probing
   * per wheel event restarts the easing from a moving baseline and the wheel
   * "glitches" (stutters, then jolts when the raycast anchor switches from a
   * body to the origin fallback). The flag gates re-probing to settled states
   * (dolly finished, drag ended, controller (re)entered).
   */
  private anchored = false;
  /**
   * The zoomTarget value the current anchor was probed at. Wheel steps
   * compose multiplicatively on top of it; if they accumulate past ~8× the
   * anchor is refreshed (no probe — just a new base) so a long scroll burst
   * can never drift arbitrarily far from the real distance to what's ahead.
   */
  private anchorValue = 30;
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  /** Raycast probe for the wheel-zoom baseline (zero per-frame allocs). */
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcCenter = new THREE.Vector2(0, 0);

  /** Fingers (or the mouse) currently down, by pointer id. */
  private readonly pointers = new Map<number, { x: number; y: number }>();
  /** Finger spacing at the last pinch step, in pixels. */
  private pinchDistance = 0;

  private dragging = false;
  private pointerId = -1;
  private lastX = 0;
  private lastY = 0;
  /** Accumulated drag distance — detects look rotations for anchor reset. */
  private dragMoved = 0;

  constructor(options: FreeCameraOptions) {
    this.camera = options.camera;
    this.canvas = options.canvas;
    this.scene = options.scene;
    this.getZoomLimits = options.getZoomLimits;
  }

  /** Take over from the camera's current pose (called on free-roam exit). */
  enter = (): void => {
    if (this.active) return;
    this.active = true;
    this.euler.setFromQuaternion(this.camera.quaternion, "YXZ");
    this.yaw = this.euler.y;
    this.pitch = clamp(this.euler.x, -PITCH_LIMIT, PITCH_LIMIT);
    // The wheel-zoom state must reflect where the camera ACTUALLY is — after
    // a free-roam flight it can be anywhere (0.3 units from a planet's
    // surface, or thousands of units out in the void). Deriving the baseline
    // from the current distance keeps every wheel step a proportional ~25%
    // of that distance: zooming never dead-ends at a limit and never
    // tunnels through a nearby body.
    this.zoom = this.zoomTarget = this.probeDistance();
    this.anchorValue = this.zoomTarget;
    this.anchored = true;
  };

  exit = (): void => {
    this.active = false;
    this.dragging = false;
    this.pointerId = -1;
    this.pointers.clear();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.active) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size > 1) {
      this.dragging = false;
      this.pinchDistance = this.fingerSpacing();
    } else {
      this.startDrag(e.pointerId, e.clientX, e.clientY);
    }
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }
  };

  private startDrag(id: number, x: number, y: number): void {
    this.dragging = true;
    this.pointerId = id;
    this.lastX = x;
    this.lastY = y;
  }

  /** Distance between the first two fingers, in pixels. */
  private fingerSpacing(): number {
    const [a, b] = this.pointers.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }

  private onPointerMove = (e: PointerEvent): void => {
    const pointer = this.pointers.get(e.pointerId);
    if (pointer) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    }
    if (this.active && this.pointers.size > 1) {
      const spacing = this.fingerSpacing();
      this.zoomBy(this.pinchDistance / spacing);
      this.pinchDistance = spacing;
      return;
    }
    if (!this.active || !this.dragging || e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.dragMoved += Math.abs(dx) + Math.abs(dy);
    const turn = e.pointerType === "touch" ? TOUCH_SENSITIVITY : LOOK_SENSITIVITY;
    this.yaw -= dx * turn;
    this.pitch = clamp(this.pitch - dy * turn, -PITCH_LIMIT, PITCH_LIMIT);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasPinching = this.pointers.size > 1;
    this.pointers.delete(e.pointerId);
    if (wasPinching) {
      // Carry on looking around with the finger that is still down.
      const [rest] = this.pointers;
      if (this.pointers.size === 1) this.startDrag(rest[0], rest[1].x, rest[1].y);
      else this.pinchDistance = this.fingerSpacing();
      return;
    }
    if (e.pointerId !== this.pointerId) return;
    const wasDragging = this.dragging;
    const moved = this.dragMoved;
    this.dragging = false;
    this.pointerId = -1;
    this.dragMoved = 0;
    // The view turned — whatever the zoom anchor pointed at is gone. Drop
    // the anchor so the next wheel event re-probes the NEW view direction
    // (once, not per event — per-event probes caused the wheel glitching).
    if (wasDragging && moved > 5) this.anchored = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    this.zoomBy(e.deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
  };

  /** Multiply the distance to what is ahead: below 1 moves closer. */
  private zoomBy(factor: number): void {
    const limits = this.getZoomLimits();
    // Re-anchor ONLY when the previous dolly has settled (and once on
    // entry). Re-probing per event while the camera is still gliding
    // restarts the easing from a moving baseline — the perceived zoom
    // glitching. Between re-anchors each step is a plain multiplicative
    // step on zoomTarget, so a burst of wheel events composes smoothly
    // (1.25 × 1.25 × …) instead of fighting the animation.
    if (!this.anchored) {
      const baseline = this.probeDistance();
      this.zoom = this.zoomTarget = baseline;
      this.anchored = true;
    }
    const baseline = this.zoomTarget;
    const next = baseline * factor;
    // Direction-aware limits: only the bound the step moves TOWARD may
    // clamp. Clamping the whole target range would dead-end zoom-IN at the
    // max limit (next > max → clamped back to max → zero dolly) and zoom-out
    // at the min. Outside the range (camera entered beyond a limit) nothing
    // clamps until it re-enters — free dolly back into range.
    const inside = baseline >= limits.min && baseline <= limits.max;
    let target = next;
    if (inside) {
      target =
        next < baseline
          ? Math.max(next, limits.min)
          : Math.min(next, limits.max);
    }
    this.zoomTarget = target;
  }

  /**
   * Distance from the camera to the nearest celestial body along the view
   * axis (world units). In open space (nothing ahead), the camera's distance
   * from the scene origin stands in so dolly stays proportional.
   *
   * Only bodies count (userData.body chain) — belts, the starfield shell and
   * orbit paths never become zoom anchors.
   */
  private probeDistance = (): number => {
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.ndcCenter, this.camera);
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        if (object.userData.body) return Math.max(hit.distance, 1e-6);
        object = object.parent;
      }
    }
    return Math.max(this.camera.position.length(), 1e-6);
  };

  /** Attach input listeners. Called once at startup; listeners self-gate. */
  attach = (): void => {
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
  };

  /**
   * Apply the look direction and the (smoothed) dolly motion.
   */
  update = (dt: number): void => {
    if (!this.active) return;

    this.euler.set(this.pitch, this.yaw, 0);
    this.camera.quaternion.setFromEuler(this.euler);

    const prevZoom = this.zoom;
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * ZOOM_SMOOTH);
    const delta = this.zoom - prevZoom;
    if (Math.abs(delta) > 1e-6) {
      // Zoom = distance to what's ahead: a shrinking zoom moves FORWARD
      // (toward it), a growing one moves back. translateZ is local, so the
      // dolly always follows the current view axis.
      this.camera.translateZ(delta);
    } else if (
      this.anchored &&
      Math.abs(this.zoomTarget - this.anchorValue) >
        DOLLY_SETTLE_FACTOR * this.anchorValue
    ) {
      // The dolly has settled but has travelled far from the anchor value.
      // Refresh the anchor WITHOUT probing (the settled distance is the
      // truth while nothing animates): long scroll bursts re-base here so
      // the composed target can never drift far from reality.
      this.anchorValue = this.zoomTarget;
      this.zoom = this.zoomTarget;
    }
  };
}
