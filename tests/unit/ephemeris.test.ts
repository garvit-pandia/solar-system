import { describe, expect, it } from "vitest";
import * as THREE from "three";
import horizons from "../fixtures/horizons.json";
import { heliocentricSceneAU } from "../../src/setup/ephemeris";

const J2000_JD = 2451545;

/** Ecliptic (x, y, z) to the scene frame, written out on purpose so the test
 * does not reuse the code it checks. */
const toScene = ([x, y, z]: number[]) => new THREE.Vector3(x, z, -y);

describe("planet positions against JPL Horizons", () => {
  for (const [name, rows] of Object.entries(horizons.planets)) {
    it(`${name} is within 0.3 degrees from 1900 to 2040`, () => {
      const actual = new THREE.Vector3();
      for (const [jd, ...xyz] of rows) {
        const expected = toScene(xyz);
        expect(heliocentricSceneAU(name, jd - J2000_JD, actual)).toBe(true);
        const degrees = THREE.MathUtils.radToDeg(actual.angleTo(expected));
        expect(degrees, `${name} at JD ${jd}`).toBeLessThan(0.3);
        expect(Math.abs(actual.length() / expected.length() - 1)).toBeLessThan(0.01);
      }
    });
  }
});

describe("dwarf planet positions against JPL Horizons", () => {
  for (const [name, rows] of Object.entries(horizons.dwarfPlanets)) {
    it(`${name} is within 0.6 degrees from 1800 to 2050`, () => {
      const actual = new THREE.Vector3();
      for (const [jd, ...xyz] of rows) {
        heliocentricSceneAU(name, jd - J2000_JD, actual);
        const degrees = THREE.MathUtils.radToDeg(actual.angleTo(toScene(xyz)));
        expect(degrees, `${name} at JD ${jd}`).toBeLessThan(0.6);
      }
    });
  }
});
