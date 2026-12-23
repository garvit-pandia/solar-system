import { expect, it } from "vitest";
import * as THREE from "three";
import { skyDirection } from "../../src/setup/starfield";

const OBLIQUITY = THREE.MathUtils.degToRad(23.4393);

const separation = (raDeg: number, decDeg: number, expected: THREE.Vector3) =>
  THREE.MathUtils.radToDeg(
    skyDirection(raDeg, decDeg, new THREE.Vector3()).angleTo(expected)
  );

// The scene is (x, z, -y) of the ecliptic frame, so ecliptic north is +Y.
// These two fail until the star sky is fixed in phase 3.
it.fails("the celestial north pole leans 23.4 degrees from ecliptic north", () => {
  const pole = new THREE.Vector3(0, Math.cos(OBLIQUITY), -Math.sin(OBLIQUITY));
  expect(separation(0, 90, pole)).toBeLessThan(0.01);
});

it.fails("Regulus sits on the ecliptic at longitude 150 degrees", () => {
  const lon = THREE.MathUtils.degToRad(149.83);
  const regulus = new THREE.Vector3(Math.cos(lon), 0, -Math.sin(lon));
  expect(separation(152.093, 11.967, regulus)).toBeLessThan(0.6);
});

it("the March equinox points along +X", () => {
  expect(separation(0, 0, new THREE.Vector3(1, 0, 0))).toBeLessThan(0.01);
});
