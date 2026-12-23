import * as THREE from "three";
import { AstroTime, Body as AstroBody, RotationAxis } from "astronomy-engine";
import { equatorialToScene, skyDirection } from "./frames";

/** Spin about the north pole, in degrees per day (IAU 2015 values). Negative
 * means the body turns backwards (Venus, Uranus). */
const SPIN_RATES: Record<string, number> = {
  Sun: 14.1844,
  Mercury: 6.1385108,
  Venus: -1.4813688,
  Earth: 360.9856122880876,
  Moon: 13.17635815,
  Mars: 350.891982443297,
  Jupiter: 870.536,
  Saturn: 810.7939024,
  Uranus: -501.1600928,
  Neptune: 541.1397757,
  Pluto: 56.3625225,
  Ceres: 952.1532,
};

/** Ceres is not in the library: IAU pole and prime meridian at J2000. */
const CERES = { ra: 291.418, dec: 66.764, spin: 170.65 };

/** Poles drift slowly, so they are only worked out again after this long. */
const REFRESH_DAYS = 10;

const Y = new THREE.Vector3(0, 1, 0);
const EQUATORIAL_Y = equatorialToScene(0, 1, 0, new THREE.Vector3());
const EQUATORIAL_NORTH = equatorialToScene(0, 0, 1, new THREE.Vector3());

const north = new THREE.Vector3();
const node = new THREE.Vector3();
const east = new THREE.Vector3();
const inverse = new THREE.Quaternion();

/**
 * Direction of a body's pole and prime meridian.
 *
 * `rig` turns the scene's +Y onto the north pole and never spins. `spin(days)`
 * is the angle about that pole that points the texture's longitude 0 (local
 * +X) where the real prime meridian points.
 */
export class BodyAxis {
  readonly rig = new THREE.Quaternion();
  private readonly rate: number;
  private cachedDays = NaN;
  private cachedSpin = 0;

  constructor(private readonly name: string) {
    this.rate = THREE.MathUtils.degToRad(SPIN_RATES[name]);
  }

  static has(name: string): boolean {
    return name in SPIN_RATES;
  }

  /** Bring the pole up to date. `days` counts from J2000. */
  update(days: number): void {
    if (Math.abs(days - this.cachedDays) < REFRESH_DAYS) return;
    this.cachedDays = days;

    let w: number;
    if (this.name === "Ceres") {
      skyDirection(CERES.ra, CERES.dec, north);
      w = CERES.spin + SPIN_RATES.Ceres * days;
    } else {
      const axis = RotationAxis(this.name as AstroBody, new AstroTime(days));
      equatorialToScene(axis.north.x, axis.north.y, axis.north.z, north);
      w = axis.spin;
    }

    // The meridian angle is counted from where the body's equator crosses the
    // celestial equator. Earth's own equator has no such crossing, so the
    // library counts from right ascension 90 degrees instead.
    if (this.name === "Earth") {
      node.copy(EQUATORIAL_Y).addScaledVector(north, -EQUATORIAL_Y.dot(north));
    } else {
      node.crossVectors(EQUATORIAL_NORTH, north);
    }
    node.normalize();
    east.crossVectors(north, node);

    const angle = THREE.MathUtils.degToRad(w % 360);
    node.multiplyScalar(Math.cos(angle)).addScaledVector(east, Math.sin(angle));

    this.rig.setFromUnitVectors(Y, north);
    node.applyQuaternion(inverse.copy(this.rig).invert());
    this.cachedSpin = Math.atan2(-node.z, node.x);
  }

  spin(days: number): number {
    return (
      (this.cachedSpin + this.rate * (days - this.cachedDays)) % (Math.PI * 2)
    );
  }
}
