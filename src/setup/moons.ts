import * as THREE from "three";
import { AstroTime, GeoMoonState, JupiterMoons } from "astronomy-engine";
import type { JupiterMoonsInfo, StateVector } from "astronomy-engine";
import { AU_KM } from "./ephemeris";
import { equatorialToScene } from "./frames";

/** Gravity of the planet and its moons, in AU^3 per day^2. */
const GM_EARTH_MOON = 8.997011e-10;
const GM_JUPITER = 2.824761e-7;

const JUPITER_MOONS: Record<string, "io" | "europa" | "ganymede" | "callisto"> = {
  Io: "io",
  Europa: "europa",
  Ganymede: "ganymede",
  Callisto: "callisto",
};

/** Moons whose real position the astronomy library can give. */
export const hasRealOrbit = (name: string): boolean =>
  name === "Moon" || name in JUPITER_MOONS;

// All four of Jupiter's moons come from one call, so keep the last answer.
let jupiterDays = NaN;
let jupiterMoons: JupiterMoonsInfo;

const stateOf = (name: string, days: number): StateVector => {
  if (name === "Moon") return GeoMoonState(new AstroTime(days));
  if (days !== jupiterDays) {
    jupiterDays = days;
    jupiterMoons = JupiterMoons(new AstroTime(days));
  }
  return jupiterMoons[JUPITER_MOONS[name]];
};

/**
 * A moon's position and the ellipse it is on right now, in km from its planet,
 * in scene axes. The Sun and other moons keep bending the ellipse, so it is
 * worked out from the moon's position and speed at each moment. That way the
 * moon always sits exactly on the ring drawn for it.
 */
export class MoonOrbit {
  readonly position = new THREE.Vector3();
  /** Half-axes of the ellipse: toward the closest point, and across it. */
  readonly major = new THREE.Vector3();
  readonly minor = new THREE.Vector3();
  readonly normal = new THREE.Vector3();
  readonly centre = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly gm: number;

  constructor(private readonly name: string) {
    this.gm = name === "Moon" ? GM_EARTH_MOON : GM_JUPITER;
  }

  update(days: number): void {
    const s = stateOf(this.name, days);
    const { position, velocity, major, minor, normal, centre, gm } = this;
    equatorialToScene(s.x, s.y, s.z, position);
    equatorialToScene(s.vx, s.vy, s.vz, velocity);

    const r = position.length();
    const speedSq = velocity.lengthSq();
    const a = 1 / (2 / r - speedSq / gm);
    normal.crossVectors(position, velocity).normalize();
    // Eccentricity vector: points at the closest point, length = eccentricity.
    major
      .copy(position)
      .multiplyScalar(speedSq / gm - 1 / r)
      .addScaledVector(velocity, -position.dot(velocity) / gm);
    const e = major.length();
    major.divideScalar(e);
    minor.crossVectors(normal, major);

    centre.copy(major).multiplyScalar(-a * e * AU_KM);
    major.multiplyScalar(a * AU_KM);
    minor.multiplyScalar(a * Math.sqrt(1 - e * e) * AU_KM);
    position.multiplyScalar(AU_KM);
  }
}
