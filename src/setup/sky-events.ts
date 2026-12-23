import * as THREE from "three";
import {
  AstroTime,
  Body,
  EclipseKind,
  GeoMoon,
  GeoVector,
  NextGlobalSolarEclipse,
  NextLunarEclipse,
  SearchGlobalSolarEclipse,
  SearchLunarEclipse,
} from "astronomy-engine";
import { AU_KM, heliocentricSceneAU } from "./ephemeris";

/**
 * Finds sky events between two moments. No page or scene code in here, so the
 * tests can run it over years at a time.
 *
 *  - Alignment: three or more planets within 5 degrees, seen from the Sun.
 *  - Conjunction: two planets within 1 degree in Earth's sky.
 *  - Eclipse: a real one, from the astronomy library.
 */
export interface SkyEvent {
  title: string;
  body: string;
  /** Body to fly to when the visitor presses View. */
  focus: string;
}

const ALIGNMENT_DEG = 5;
const CONJUNCTION_DEG = 1;
/** An event must end by this margin before it can be announced again. */
const EXIT_MARGIN_DEG = 0.5;
/** Closer to the Sun than this, a pair is lost in its glare. */
const GLARE_DEG = 15;
const STEP_DAYS = 1;
const MINUTES_PER_DAY = 1440;

const PLANETS = [
  "Mercury",
  "Venus",
  "Earth",
  "Mars",
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
];
const EARTH = PLANETS.indexOf("Earth");

const degreesBetween = (a: THREE.Vector3, b: THREE.Vector3): number =>
  THREE.MathUtils.radToDeg(a.angleTo(b));

const dateOf = (days: number): Date => new AstroTime(days).date;

const formatDay = (days: number): string =>
  dateOf(days).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** To the nearest minute. */
const formatTime = (days: number): string =>
  dateOf(days + 0.5 / MINUTES_PER_DAY).toISOString().slice(11, 16);

const joinNames = (names: string[]): string =>
  `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

interface Eclipse {
  start: number;
  end: number;
  event: SkyEvent;
}

const SUN_KM = 695700;
const MOON_KM = 1737.4;
const EARTH_KM = 6378.1;

/** How far, in km, the Moon's outer shadow misses Earth (negative = a hit). */
const shadowGapKm = (days: number): number => {
  const time = new AstroTime(days);
  const sun = GeoVector(Body.Sun, time, true);
  const moon = GeoMoon(time);
  const axis = new THREE.Vector3(moon.x - sun.x, moon.y - sun.y, moon.z - sun.z);
  const sunToMoon = axis.length();
  axis.divideScalar(sunToMoon);
  const toEarth = new THREE.Vector3(-moon.x, -moon.y, -moon.z);
  const along = toEarth.dot(axis);
  if (along < 0) return Infinity;
  const miss = toEarth.addScaledVector(axis, -along).length() * AU_KM;
  const shadow = MOON_KM + ((SUN_KM + MOON_KM) * along) / sunToMoon;
  return miss - shadow - EARTH_KM;
};

/** Moment the shadow touches or leaves Earth, searching away from the peak. */
const shadowContact = (peak: number, direction: 1 | -1): number => {
  let inside = 0;
  let outside = 0.25;
  for (let i = 0; i < 16; i++) {
    const middle = (inside + outside) / 2;
    if (shadowGapKm(peak + direction * middle) < 0) inside = middle;
    else outside = middle;
  }
  return peak + direction * inside;
};

const capitalise = (text: string): string =>
  text[0].toUpperCase() + text.slice(1);

/** First solar eclipse that ends after `days`. */
const solarEclipseAfter = (days: number): Eclipse => {
  let info = SearchGlobalSolarEclipse(new AstroTime(days - 1));
  while (shadowContact(info.peak.ut, 1) < days) {
    info = NextGlobalSolarEclipse(info.peak);
  }
  const peak = info.peak.ut;
  return {
    start: shadowContact(peak, -1),
    end: shadowContact(peak, 1),
    event: {
      title: `${capitalise(info.kind)} solar eclipse`,
      body: `The Moon's shadow crosses Earth on ${formatDay(peak)}. The eclipse is greatest at ${formatTime(peak)} UTC.`,
      focus: "Earth",
    },
  };
};

/** First lunar eclipse that ends after `days`. */
const lunarEclipseAfter = (days: number): Eclipse => {
  let info = SearchLunarEclipse(new AstroTime(days - 1));
  while (info.peak.ut + info.sd_penum / MINUTES_PER_DAY < days) {
    info = NextLunarEclipse(info.peak);
  }
  const peak = info.peak.ut;
  const half = info.sd_penum / MINUTES_PER_DAY;
  const faint = info.kind === EclipseKind.Penumbral;
  return {
    start: peak - half,
    end: peak + half,
    event: {
      title: `${capitalise(info.kind)} lunar eclipse`,
      body: `The Moon passes through ${
        faint ? "the faint outer part of Earth's shadow" : "Earth's shadow"
      } on ${formatDay(peak)}. The eclipse is greatest at ${formatTime(peak)} UTC.`,
      focus: "Moon",
    },
  };
};

/** Remembers the next eclipse so the search runs once per eclipse. */
class EclipseWatch {
  private from = NaN;
  private next?: Eclipse;
  /** Start of the eclipse already announced and still under way. */
  private announced = NaN;

  constructor(private readonly find: (days: number) => Eclipse) {}

  reset(): void {
    this.announced = NaN;
  }

  scan(from: number, to: number, out: SkyEvent[]): void {
    if (!this.next || from < this.from || from > this.next.end) {
      this.from = from;
      this.next = this.find(from);
    }
    // find() only returns eclipses that end after `from`.
    const { start, event } = this.next;
    if (start > to) {
      this.announced = NaN;
    } else if (this.announced !== start) {
      this.announced = start;
      out.push(event);
    }
  }
}

export class SkyEventFinder {
  private readonly positions = PLANETS.map(() => new THREE.Vector3());
  private readonly fromEarth = PLANETS.map(() => new THREE.Vector3());
  private readonly sun = new THREE.Vector3();
  private aligned = false;
  private readonly closePairs = new Set<string>();
  private readonly solar = new EclipseWatch(solarEclipseAfter);
  private readonly lunar = new EclipseWatch(lunarEclipseAfter);

  /** Forget what was announced (after a jump to another date). */
  reset(): void {
    this.aligned = false;
    this.closePairs.clear();
    this.solar.reset();
    this.lunar.reset();
  }

  /**
   * Events that began between two moments, in days since J2000. Time may run
   * backwards.
   */
  scan(previous: number, now: number): SkyEvent[] {
    const events: SkyEvent[] = [];
    const steps = Math.max(1, Math.ceil(Math.abs(now - previous) / STEP_DAYS));
    for (let i = 1; i <= steps; i++) {
      this.scanPlanets(previous + ((now - previous) * i) / steps, events);
    }
    const from = Math.min(previous, now);
    const to = Math.max(previous, now);
    this.solar.scan(from, to, events);
    this.lunar.scan(from, to, events);
    return events;
  }

  private scanPlanets(days: number, out: SkyEvent[]): void {
    PLANETS.forEach((name, i) => heliocentricSceneAU(name, days, this.positions[i]));
    this.scanAlignment(days, out);
    this.scanConjunctions(days, out);
  }

  private scanAlignment(days: number, out: SkyEvent[]): void {
    const group = this.largestGroup(
      this.aligned ? ALIGNMENT_DEG + EXIT_MARGIN_DEG : ALIGNMENT_DEG
    );
    const aligned = group.length >= 3;
    if (aligned && !this.aligned) {
      out.push({
        title: `${group.length}-planet alignment`,
        body: `${joinNames(group)} are within ${ALIGNMENT_DEG}° of each other as seen from the Sun on ${formatDay(days)}. From Earth they do not line up like this.`,
        focus: group[0],
      });
    }
    this.aligned = aligned;
  }

  /** Largest set of planets that are all within `limit` degrees of each other. */
  private largestGroup(limit: number): string[] {
    const n = PLANETS.length;
    // near[i] has bit j set when planets i and j are close together.
    const near = PLANETS.map((_, i) => {
      let bits = 1 << i;
      for (let j = 0; j < n; j++) {
        if (j !== i && degreesBetween(this.positions[i], this.positions[j]) < limit) {
          bits |= 1 << j;
        }
      }
      return bits;
    });
    let best = 0;
    let bestSize = 0;
    for (let set = 1; set < 1 << n; set++) {
      let size = 0;
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        if (set & (1 << i)) {
          size++;
          ok = (near[i] & set) === set;
        }
      }
      if (ok && size > bestSize) {
        best = set;
        bestSize = size;
      }
    }
    return PLANETS.filter((_, i) => best & (1 << i));
  }

  private scanConjunctions(days: number, out: SkyEvent[]): void {
    this.sun.copy(this.positions[EARTH]).negate();
    this.positions.forEach((p, i) =>
      this.fromEarth[i].copy(p).sub(this.positions[EARTH])
    );
    for (let i = 0; i < PLANETS.length; i++) {
      for (let j = i + 1; j < PLANETS.length; j++) {
        if (i === EARTH || j === EARTH) continue;
        const key = `${PLANETS[i]} and ${PLANETS[j]}`;
        const gap = degreesBetween(this.fromEarth[i], this.fromEarth[j]);
        if (gap > CONJUNCTION_DEG + EXIT_MARGIN_DEG) {
          this.closePairs.delete(key);
        } else if (gap < CONJUNCTION_DEG && !this.closePairs.has(key)) {
          this.closePairs.add(key);
          const glare = degreesBetween(this.fromEarth[i], this.sun) < GLARE_DEG;
          out.push({
            title: "Conjunction",
            body: `${key} are less than ${CONJUNCTION_DEG}° apart in Earth's sky on ${formatDay(days)}.${
              glare ? " They are too close to the Sun to see." : ""
            }`,
            focus: "Earth",
          });
        }
      }
    }
  }
}
