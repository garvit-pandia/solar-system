import { describe, expect, it } from "vitest";
import * as THREE from "three";
import horizons from "../fixtures/horizons.json";
import planets from "../../src/planets.json";
import { BodyAxis } from "../../src/setup/axes";
import { AU_KM, heliocentricSceneAU } from "../../src/setup/ephemeris";
import { MoonOrbit } from "../../src/setup/moons";

const J2000_JD = 2451545;
const { radToDeg } = THREE.MathUtils;
const daysAt = (iso: string) => (Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 86400000;
const toScene = ([x, y, z]: number[]) => new THREE.Vector3(x, z, -y);

/** Latitude and east longitude on a body of a direction in scene axes. */
const surfacePoint = (name: string, days: number, direction: THREE.Vector3) => {
  const axis = new BodyAxis(name);
  axis.update(days);
  const local = direction
    .clone()
    .normalize()
    .applyQuaternion(axis.rig.clone().invert())
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -axis.spin(days));
  return {
    lat: radToDeg(Math.asin(local.y)),
    lon: radToDeg(Math.atan2(-local.z, local.x)),
  };
};

const sunFrom = (name: string, days: number) => {
  const v = new THREE.Vector3();
  heliocentricSceneAU(name, days, v);
  return v.negate();
};

describe("moon positions against JPL Horizons", () => {
  for (const name of ["Moon", "Io", "Europa", "Ganymede", "Callisto"] as const) {
    it(`${name} is within 0.5 degrees and sits on its ring`, () => {
      const orbit = new MoonOrbit(name);
      for (const [jd, ...xyz] of horizons.moons[name]) {
        orbit.update(jd - J2000_JD);
        const expected = toScene(xyz);
        expect(radToDeg(orbit.position.angleTo(expected)), `JD ${jd}`).toBeLessThan(0.5);
        expect(orbit.position.length() / (expected.length() * AU_KM)).toBeCloseTo(1, 1);

        const fromCentre = orbit.position.clone().sub(orbit.centre);
        const u = fromCentre.dot(orbit.major) / orbit.major.lengthSq();
        const v = fromCentre.dot(orbit.minor) / orbit.minor.lengthSq();
        expect(Math.hypot(u, v)).toBeCloseTo(1, 4);
      }
    });
  }

  const simple = { Titan: 4, Triton: 23, Charon: 0.2 };
  for (const [name, limit] of Object.entries(simple)) {
    it(`${name}'s simple orbit is within ${limit} degrees`, () => {
      const body = planets.find((p) => p.name === name)!;
      for (const [jd, ...xyz] of horizons.moons[name as keyof typeof simple]) {
        const days = jd - J2000_JD;
        const axis = new BodyAxis(body.orbits!);
        axis.update(days);
        const angle = (days / body.period) * Math.PI * 2 + body.offset!;
        const actual = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
        actual.applyQuaternion(axis.rig);
        expect(radToDeg(actual.angleTo(toScene(xyz))), `JD ${jd}`).toBeLessThan(limit);
      }
    });
  }
});

describe("poles and spin", () => {
  it.each([
    ["2026-06-21T08:24:00Z", 23.44],
    ["2026-12-21T20:50:00Z", -23.44],
    ["2026-03-20T14:46:00Z", 0],
  ])("the Sun is overhead at the right latitude on %s", (iso, latitude) => {
    const days = daysAt(iso);
    expect(Math.abs(surfacePoint("Earth", days, sunFrom("Earth", days)).lat - latitude)).toBeLessThan(0.05);
  });

  it("the Sun is over Greenwich near noon UTC and over the Pacific at midnight", () => {
    // The Sun crosses Greenwich at 12:01:50 UTC on this day.
    const noon = daysAt("2026-06-21T12:01:50Z");
    expect(Math.abs(surfacePoint("Earth", noon, sunFrom("Earth", noon)).lon)).toBeLessThan(0.15);
    const midnight = noon + 0.5;
    expect(Math.abs(surfacePoint("Earth", midnight, sunFrom("Earth", midnight)).lon)).toBeGreaterThan(179.5);
  });

  it("the Moon keeps its near side toward Earth", () => {
    const orbit = new MoonOrbit("Moon");
    for (let days = 9800; days < 9830; days += 3) {
      orbit.update(days);
      const { lat, lon } = surfacePoint("Moon", days, orbit.position.clone().negate());
      expect(Math.abs(lat)).toBeLessThan(7.5);
      expect(Math.abs(lon)).toBeLessThan(8.5);
    }
  });

  it.each(["Sun", "Mercury", "Venus", "Earth", "Moon", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"])(
    "%s spins smoothly when its pole is worked out again",
    (name) => {
      const kept = new BodyAxis(name);
      const fresh = new BodyAxis(name);
      kept.update(9000);
      fresh.update(9009.9);
      const direction = (axis: BodyAxis) =>
        new THREE.Vector3(1, 0, 0)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), axis.spin(9009.9))
          .applyQuaternion(axis.rig);
      expect(radToDeg(direction(kept).angleTo(direction(fresh)))).toBeLessThan(0.2);
    }
  );

  it("the eclipse of 12 August 2026 is greatest near Iceland", () => {
    const days = daysAt("2026-08-12T17:46:00Z");
    const orbit = new MoonOrbit("Moon");
    orbit.update(days);
    const sun = sunFrom("Earth", days).multiplyScalar(AU_KM);
    const ray = new THREE.Ray(sun, orbit.position.clone().sub(sun).normalize());
    const hit = ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 6371), new THREE.Vector3());
    expect(hit).not.toBeNull();
    const { lat, lon } = surfacePoint("Earth", days, hit!);
    expect(Math.abs(lat - 65.2)).toBeLessThan(2);
    expect(Math.abs(lon + 25.2)).toBeLessThan(3);
  });
});
