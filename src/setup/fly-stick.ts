/** How far the knob travels from the middle, in pixels. */
const TRAVEL = 44;
/** Pushes smaller than this share of the travel do nothing. */
const DEAD_ZONE = 0.12;

/**
 * Turn a push in pixels into a direction and a strength from 0 to 1. The
 * strength is squared, so a small push gives slow, exact flight.
 */
export const readStick = (dx: number, dy: number): { x: number; y: number } => {
  const length = Math.hypot(dx, dy);
  const push = Math.min(1, length / TRAVEL);
  if (push <= DEAD_ZONE) return { x: 0, y: 0 };
  const strength = ((push - DEAD_ZONE) / (1 - DEAD_ZONE)) ** 2;
  return { x: (dx / length) * strength, y: (dy / length) * strength };
};

/** The thumb stick for Free Roam on touch screens. Up on the stick is forward. */
export class FlyStick {
  private readonly element = document.getElementById("fly-stick") as HTMLElement;
  private readonly knob = document.getElementById("fly-stick-knob") as HTMLElement;
  private readonly onChange: (x: number, forward: number) => void;
  private pointerId: number | null = null;

  constructor(onChange: (x: number, forward: number) => void) {
    this.onChange = onChange;
    this.element.addEventListener("pointerdown", (e) => {
      if (this.pointerId !== null) return;
      this.pointerId = e.pointerId;
      this.element.setPointerCapture(e.pointerId);
      this.move(e);
    });
    this.element.addEventListener("pointermove", (e) => {
      if (e.pointerId === this.pointerId) this.move(e);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      this.element.addEventListener(type, (e) => {
        if (e.pointerId === this.pointerId) this.release();
      });
    }
    window.addEventListener("blur", this.release);
  }

  /** Let go: the knob returns to the middle and the flight stops. */
  release = (): void => {
    this.pointerId = null;
    this.knob.style.transform = "";
    this.onChange(0, 0);
  };

  private move(e: PointerEvent): void {
    const box = this.element.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2);
    const dy = e.clientY - (box.top + box.height / 2);
    const shown = Math.min(1, TRAVEL / Math.max(1, Math.hypot(dx, dy)));
    this.knob.style.transform = `translate(${dx * shown}px, ${dy * shown}px)`;
    const { x, y } = readStick(dx, dy);
    this.onChange(x, -y);
  }
}
