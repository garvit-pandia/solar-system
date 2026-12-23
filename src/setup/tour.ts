/** Bodies visited by the tour, in order. */
export const TOUR_SEQUENCE: string[] = [
  "Sun",
  "Mercury",
  "Venus",
  "Earth",
  "Moon",
  "Mars",
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
];

const FLIGHT_MS = 2200;
const DWELL_MS = 2500;

/** Fly to a body, open its card, and call `onArrive` at the end. */
export type FlyTo = (
  name: string,
  durationMs: number,
  onArrive: () => void
) => void;

/**
 * Tour: flies from body to body and stays at each for a moment. Any click, tap,
 * scroll or Esc stops it. A flight that has begun still arrives, so the visitor
 * always ends up at a body.
 */
export class CinematicTour {
  private readonly flyTo: FlyTo;
  private running = false;
  private dwellTimer = 0;

  constructor(flyTo: FlyTo) {
    this.flyTo = flyTo;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.stop();
    });
    // Capture phase, so a click on the scene stops the tour first.
    document.addEventListener("pointerdown", this.stop, true);
    document.addEventListener("wheel", this.stop, {
      capture: true,
      passive: true,
    });
  }

  start = (): void => {
    if (this.running) return;
    this.running = true;
    this.visit(0);
  };

  stop = (): void => {
    this.running = false;
    window.clearTimeout(this.dwellTimer);
  };

  isRunning = (): boolean => this.running;

  private visit(index: number): void {
    if (index >= TOUR_SEQUENCE.length) {
      this.running = false;
      return;
    }
    this.flyTo(TOUR_SEQUENCE[index], FLIGHT_MS, () => {
      if (!this.running) return;
      this.dwellTimer = window.setTimeout(() => this.visit(index + 1), DWELL_MS);
    });
  }
}
