import * as THREE from "three";
import type { SolarSystem } from "./solar-system";
import { getWorldScale } from "./solar-system";
import type { Body } from "./planetary-object";

/** A body drawn larger than this needs no name beside it, in pixels. */
const MAX_RADIUS = 60;
const GAP = 8;
const HEIGHT = 18;
const MOON = 2;
const DWARF = 3;

interface Entry {
  name: string;
  body: Body;
  mesh: THREE.Object3D;
  radius: number;
  element: HTMLElement;
  /** Order in which names claim space: lower first. */
  rank: number;
  width: number;
  shown: boolean;
  x: number;
  y: number;
}

/** Earth first, because it is the one people look for. */
const rankOf = (name: string, body: Body): number => {
  if (name === "Earth") return 0;
  if (body.category === "Dwarf planet") return DWARF;
  return body.type === "moon" ? MOON : 1;
};

/**
 * Names beside the bodies, so a visitor can tell the planets apart from far
 * away and see where to go next. Names of moons show only near their planet.
 * A name goes to the right of its body, or to the left if another name is there,
 * or is hidden if both sides are taken.
 *
 * The names ignore the pointer. `at()` tells the click handler what is there,
 * so dragging and scrolling work on top of them.
 */
export class BodyNames {
  private readonly entries: Entry[] = [];
  private readonly solarSystem: SolarSystem;
  private readonly position = new THREE.Vector3();
  private readonly cover = new THREE.Vector3();
  private readonly cameraPosition = new THREE.Vector3();
  private readonly layer = document.createElement("div");

  constructor(solarSystem: SolarSystem) {
    this.solarSystem = solarSystem;
    this.layer.id = "body-names";
    this.layer.setAttribute("aria-hidden", "true");
    for (const [name, object] of Object.entries(solarSystem)) {
      if (object.type === "ring") continue;
      const body = object.mesh.userData.body as Body;
      const element = document.createElement("span");
      element.textContent = name;
      this.layer.appendChild(element);
      this.entries.push({
        name,
        body,
        mesh: object.mesh,
        radius: object.baseRadius,
        element,
        rank: rankOf(name, body),
        width: 0,
        shown: false,
        x: 0,
        y: 0,
      });
    }
    this.entries.sort((a, b) => a.rank - b.rank);
    document.body.appendChild(this.layer);
    // Widths change when the typeface arrives.
    void document.fonts?.ready.then(() => {
      for (const entry of this.entries) entry.width = 0;
    });
  }

  /** The body whose name is at a screen point. */
  at(x: number, y: number, slop: number): Body | null {
    for (const e of this.entries) {
      if (
        e.shown &&
        x > e.x - slop &&
        x < e.x + e.width + slop &&
        Math.abs(y - e.y) < HEIGHT / 2 + slop
      ) {
        return e.body;
      }
    }
    return null;
  }

  isShown = (name: string): boolean =>
    this.entries.some((e) => e.name === name && e.shown);

  update(
    camera: THREE.PerspectiveCamera,
    focus: string,
    overview: boolean,
    visible: boolean,
    width: number,
    height: number
  ): void {
    camera.getWorldPosition(this.cameraPosition);
    const pixels =
      height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Moons of the planet in view: the focused one, or the planet of the
    // focused moon.
    const focused = this.solarSystem[focus];
    const family = focused.type === "moon" ? focused.orbits : focus;

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      e.mesh.getWorldPosition(this.position);
      const distance = this.position.distanceTo(this.cameraPosition);
      const radius = (e.radius * getWorldScale(e.name) * pixels) / distance;
      this.position.project(camera);
      const x = ((this.position.x + 1) * width) / 2;
      const y = ((1 - this.position.y) * height) / 2;

      const show =
        visible &&
        (e.name !== focus || overview) &&
        (e.rank !== DWARF || overview) &&
        e.mesh.visible &&
        this.position.z < 1 &&
        radius < MAX_RADIUS &&
        x > 0 &&
        x < width &&
        y > 0 &&
        y < height &&
        (e.rank !== MOON || e.body.orbits === family) &&
        !this.isBehind("Sun", e.name, camera, distance, x, y, pixels, width, height) &&
        !this.isBehind(focus, e.name, camera, distance, x, y, pixels, width, height);

      if (show && e.width === 0) e.width = e.element.offsetWidth;
      e.y = y;
      e.x = x + radius + GAP;
      let free = show && this.isFree(i);
      if (show && !free) {
        e.x = x - radius - GAP - e.width;
        free = this.isFree(i);
      }
      if (free) {
        e.element.style.transform = `translate(${e.x.toFixed(1)}px, ${(e.y - HEIGHT / 2).toFixed(1)}px)`;
      }
      if (free !== e.shown) {
        e.shown = free;
        e.element.classList.toggle("shown", free);
      }
    }
  }

  /** Whether no earlier name is in the way. */
  private isFree(index: number): boolean {
    const e = this.entries[index];
    for (let j = 0; j < index; j++) {
      const other = this.entries[j];
      if (
        other.shown &&
        e.x < other.x + other.width + GAP &&
        other.x < e.x + e.width + GAP &&
        Math.abs(e.y - other.y) < HEIGHT
      ) {
        return false;
      }
    }
    return true;
  }

  /** Whether a nearer body covers this screen point. */
  private isBehind(
    cover: string,
    name: string,
    camera: THREE.PerspectiveCamera,
    distance: number,
    x: number,
    y: number,
    pixels: number,
    width: number,
    height: number
  ): boolean {
    if (cover === name) return false;
    const object = this.solarSystem[cover];
    object.mesh.getWorldPosition(this.cover);
    const coverDistance = this.cover.distanceTo(this.cameraPosition);
    if (coverDistance >= distance) return false;
    const radius =
      (object.baseRadius * getWorldScale(cover) * pixels) / coverDistance;
    this.cover.project(camera);
    if (this.cover.z > 1) return false;
    return (
      Math.hypot(
        ((this.cover.x + 1) * width) / 2 - x,
        ((1 - this.cover.y) * height) / 2 - y
      ) < radius
    );
  }
}
