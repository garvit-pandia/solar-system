import { Body } from "./planetary-object";

/** Planets show their distance from the Sun, moons from their planet. */
const formatDistance = (body: Body): string => {
  if (body.type === "moon" && body.orbits) {
    const km = Math.round(body.distance * 1e6).toLocaleString("en-US");
    return `${km} km from ${body.orbits}`;
  }
  return body.distanceAU ? `${body.distanceAU.toLocaleString()} AU` : "—";
};

/** New moons are still being found around the giant planets, so date those. */
const formatMoons = (body: Body): string => {
  if (body.moons === undefined) return "—";
  return body.moons > 10 ? `${body.moons} (Dec 2026)` : String(body.moons);
};

export class InfoPanel {
  private element: HTMLElement;
  private nameEl: HTMLElement;
  private radiusEl: HTMLElement;
  private dayEl: HTMLElement;
  private yearEl: HTMLElement;
  private tempEl: HTMLElement;
  private gravityEl: HTMLElement;
  private moonsEl: HTMLElement;
  private distanceEl: HTMLElement;
  private compositionEl: HTMLElement;
  private whyEl: HTMLElement;
  private missionEl: HTMLElement;
  private factEl: HTMLElement;
  private noteEl: HTMLElement;
  isOpen = false;

  constructor() {
    this.element = document.getElementById("info-panel") as HTMLElement;
    this.nameEl = document.getElementById("info-name") as HTMLElement;
    this.radiusEl = document.getElementById("info-radius") as HTMLElement;
    this.dayEl = document.getElementById("info-day") as HTMLElement;
    this.yearEl = document.getElementById("info-year") as HTMLElement;
    this.tempEl = document.getElementById("info-temp") as HTMLElement;
    this.gravityEl = document.getElementById("info-gravity") as HTMLElement;
    this.moonsEl = document.getElementById("info-moons") as HTMLElement;
    this.distanceEl = document.getElementById("info-distance") as HTMLElement;
    this.compositionEl = document.getElementById("info-composition") as HTMLElement;
    this.whyEl = document.getElementById("info-why") as HTMLElement;
    this.missionEl = document.getElementById("info-mission") as HTMLElement;
    this.factEl = document.getElementById("info-fact") as HTMLElement;
    this.noteEl = document.getElementById("info-note") as HTMLElement;

    document
      .getElementById("btn-info-close")
      ?.addEventListener("click", () => this.close());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
  }

  open(body: Body) {
    this.nameEl.textContent = body.name;
    this.radiusEl.textContent = `${body.radius.toLocaleString()} km${
      body.type === "ring" ? " (outer edge)" : ""
    }`;
    this.dayEl.textContent = body.daylength
      ? `${Math.abs(body.daylength).toLocaleString()} hrs`
      : "—";
    this.yearEl.textContent = body.period
      ? `${Math.abs(body.period).toLocaleString()} days`
      : "—";
    this.tempEl.textContent =
      body.temp !== undefined ? `${body.temp.toLocaleString()}°C` : "—";
    this.gravityEl.textContent = body.gravity
      ? body.gravity.toLocaleString() + " m/s²"
      : "—";
    this.moonsEl.textContent = formatMoons(body);
    this.distanceEl.textContent = formatDistance(body);
    this.compositionEl.textContent = body.composition ?? "—";
    this.whyEl.textContent = body.whyMatters ?? "—";
    this.missionEl.textContent = body.mission ?? "—";
    this.factEl.textContent = body.funFact ?? "";
    this.factEl.style.display = body.funFact ? "block" : "none";
    const notes = [
      body.approximate && "Position approximate.",
      body.imaginedSurface && "Surface is an artist's impression.",
    ].filter(Boolean);
    this.noteEl.textContent = notes.join(" ");
    this.noteEl.style.display = notes.length ? "block" : "none";
    this.element.classList.add("visible");
    this.isOpen = true;
  }

  close() {
    this.element.classList.remove("visible");
    this.isOpen = false;
  }
}
