import { describe, expect, it } from "vitest";
import { SkyEventFinder } from "../../src/setup/sky-events";

const daysAt = (iso: string) => (Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 86400000;

const run = (from: string, to: string, step: number) => {
  const finder = new SkyEventFinder();
  const events = [];
  const end = daysAt(to);
  let now = daysAt(from);
  while (Math.abs(end - now) > Math.abs(step)) {
    events.push(...finder.scan(now, now + step));
    now += step;
  }
  return events;
};

describe("sky events", () => {
  it.each([0.25, 1, 20])("finds the four eclipses of 2026 in steps of %s days", (step) => {
    const eclipses = run("2026-01-01", "2027-01-01", step).filter((e) => e.title.includes("eclipse"));
    expect(eclipses.map((e) => e.title).sort()).toEqual([
      "Annular solar eclipse",
      "Partial lunar eclipse",
      "Total lunar eclipse",
      "Total solar eclipse",
    ]);
    const total = eclipses.find((e) => e.title === "Total solar eclipse")!;
    expect(total.body).toContain("12 August 2026");
    expect(total.body).toMatch(/17:4[5-7] UTC/);
  });

  it("finds the same eclipses when time runs backwards", () => {
    const eclipses = run("2027-01-01", "2026-01-01", -1).filter((e) => e.title.includes("eclipse"));
    expect(eclipses).toHaveLength(4);
  });

  it("announces the August 2026 eclipse only while the shadow is on Earth", () => {
    const at = (iso: string) => {
      const days = daysAt(iso);
      return new SkyEventFinder().scan(days, days).filter((e) => e.title.includes("solar"));
    };
    expect(at("2026-08-12T15:25:00Z")).toHaveLength(0);
    expect(at("2026-08-12T15:45:00Z")).toHaveLength(1);
    expect(at("2026-08-12T19:45:00Z")).toHaveLength(1);
    expect(at("2026-08-12T20:10:00Z")).toHaveLength(0);
  });

  it("finds the Venus and Neptune conjunction of 7 March 2026 once", () => {
    const found = run("2026-02-20", "2026-03-20", 1).filter((e) =>
      e.body.startsWith("Venus and Neptune")
    );
    expect(found).toHaveLength(1);
    expect(found[0].body).toMatch(/[678] March 2026/);
  });

  it("announces repeats, and neither too rarely nor too often", () => {
    const events = run("2000-01-01", "2020-01-01", 1);
    const perYear = (title: string) => events.filter((e) => e.title.includes(title)).length / 20;
    expect(perYear("Conjunction")).toBeGreaterThan(4);
    expect(perYear("Conjunction")).toBeLessThan(12);
    expect(perYear("alignment")).toBeGreaterThan(0.2);
    expect(perYear("alignment")).toBeLessThan(6);
  });
});
