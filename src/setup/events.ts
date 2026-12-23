import { daysSinceJ2000FromElapsed } from "./ephemeris";
import { SkyEventFinder } from "./sky-events";
import type { SkyEvent } from "./sky-events";

interface EventScannerOptions {
  /** Current sim clock, in elapsed units. */
  getElapsed: () => number;
  /** "View" button: fly to the event's body. */
  onSelect: (name: string) => void;
}

const SCAN_INTERVAL_MS = 500;
const TOAST_MS = 9000;
/** A bigger step than this is a jump to another date, not time passing. The
 * fastest speed covers about 33 days between two scans. */
const JUMP_DAYS = 60;

/** Shows a short message when the simulation passes an alignment, a
 * conjunction or an eclipse (see sky-events.ts for the rules). */
export class EventScanner {
  private readonly options: EventScannerOptions;
  private readonly finder = new SkyEventFinder();
  private lastScanMs = 0;
  private lastDays = NaN;
  private hideTimer = 0;
  private focus = "Earth";

  constructor(options: EventScannerOptions) {
    this.options = options;
    document.getElementById("btn-event-view")?.addEventListener("click", () => {
      this.hide();
      this.options.onSelect(this.focus);
    });
    document
      .getElementById("btn-event-close")
      ?.addEventListener("click", this.hide);
  }

  /** Called every frame. Scans twice a second. */
  update = (nowMs: number): void => {
    if (nowMs - this.lastScanMs < SCAN_INTERVAL_MS) return;
    this.lastScanMs = nowMs;

    const days = daysSinceJ2000FromElapsed(this.options.getElapsed());
    if (days === this.lastDays) return; // paused
    if (!(Math.abs(days - this.lastDays) <= JUMP_DAYS)) {
      this.finder.reset();
      this.lastDays = days;
      this.hide();
    }
    const events = this.finder.scan(this.lastDays, days);
    this.lastDays = days;

    // At high speed events come faster than anyone can read, so let the
    // current message finish. Eclipses are listed last and win a tie.
    const toast = document.getElementById("event-toast");
    if (events.length && toast?.hidden) this.show(events[events.length - 1]);
  };

  private show(event: SkyEvent): void {
    this.focus = event.focus;
    document.getElementById("event-title")!.textContent = event.title;
    document.getElementById("event-body")!.textContent = event.body;
    document.getElementById("event-toast")!.hidden = false;
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(this.hide, TOAST_MS);
  }

  private hide = (): void => {
    window.clearTimeout(this.hideTimer);
    const toast = document.getElementById("event-toast");
    if (toast) toast.hidden = true;
  };
}
