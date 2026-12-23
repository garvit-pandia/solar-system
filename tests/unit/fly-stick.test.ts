import { describe, expect, it } from "vitest";
import { readStick } from "../../src/setup/fly-stick";

describe("thumb stick", () => {
  it("does nothing for a push inside the dead zone", () => {
    expect(readStick(0, 0)).toEqual({ x: 0, y: 0 });
    expect(readStick(3, -3)).toEqual({ x: 0, y: 0 });
  });

  it("reaches full strength at the edge and no more beyond it", () => {
    expect(Math.hypot(...Object.values(readStick(0, -44)))).toBeCloseTo(1);
    expect(Math.hypot(...Object.values(readStick(300, 400)))).toBeCloseTo(1);
  });

  it("keeps the direction and gives a half push less than half the speed", () => {
    const { x, y } = readStick(22, 0);
    expect(y).toBeCloseTo(0);
    expect(x).toBeGreaterThan(0.05);
    expect(x).toBeLessThan(0.5);
  });
});
