import * as THREE from "three";

/**
 * Sky frames.
 *
 * Catalogues and the astronomy library use equatorial J2000 axes (X to the
 * March equinox, Z to the celestial north pole). Planet orbits use ecliptic
 * axes, and the scene is Y-up: scene = (x, z, -y) of the ecliptic frame. Every
 * conversion goes through here so stars, planets and poles always agree.
 */
const OBLIQUITY = 23.4392911 * (Math.PI / 180);
const COS_EPS = Math.cos(OBLIQUITY);
const SIN_EPS = Math.sin(OBLIQUITY);

/** Equatorial J2000 vector to the scene frame. Length is kept. */
export const equatorialToScene = (
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3
): THREE.Vector3 =>
  out.set(x, z * COS_EPS - y * SIN_EPS, -(y * COS_EPS + z * SIN_EPS));

/** Right ascension and declination in degrees to a unit scene vector. */
export const skyDirection = (
  raDeg: number,
  decDeg: number,
  out: THREE.Vector3
): THREE.Vector3 => {
  const ra = THREE.MathUtils.degToRad(raDeg);
  const dec = THREE.MathUtils.degToRad(decDeg);
  return equatorialToScene(
    Math.cos(dec) * Math.cos(ra),
    Math.cos(dec) * Math.sin(ra),
    Math.sin(dec),
    out
  );
};
