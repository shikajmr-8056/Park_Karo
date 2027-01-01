import { describe, expect, it } from "vitest";

import { DEFAULT_TARIFFS } from "./parking-domain";
import {
  buildDefaultGates,
  calibratePolygonFromCorners,
  convertPlanToDemoSlots,
  DEFAULT_PLANNER_DIMENSIONS,
  fromMetres,
  generateTopLayouts,
  getPolygonArea,
  makeRectanglePolygon,
  toMetres,
  validateLayoutSpots,
} from "./parking-planner";

describe("Parking layout planner", () => {
  it("converts feet and metres and calculates rectangle area accurately", () => {
    expect(toMetres(10, "ft")).toBeCloseTo(3.048, 4);
    expect(fromMetres(3.048, "ft")).toBeCloseTo(10, 4);

    const rect = makeRectanglePolygon(25, 20);
    expect(getPolygonArea(rect)).toBeCloseTo(500, 4);
  });

  it("calibrates polygon from tapped corners and checks accuracy against second side", () => {
    // 200x100 px rectangle representing 20m x 10m
    const corners = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: 100 },
    ];
    const good = calibratePolygonFromCorners(corners, 0, 20, 1, 10);
    expect(good.accuracyStatus).toBe("good");
    expect(good.accuracyErrorPct).toBeCloseTo(0, 2);
    expect(getPolygonArea(good.boundary)).toBeCloseTo(200, 1);

    const off = calibratePolygonFromCorners(corners, 0, 20, 1, 18);
    expect(off.accuracyStatus).toBe("check");
    expect(off.accuracyErrorPct).toBeGreaterThan(8);
  });

  it("returns top 3 non-overlapping, in-bounds layouts for a rectangle with blocked zone", () => {
    const boundary = makeRectanglePolygon(32, 24);
    const gates = buildDefaultGates(boundary, 1, 1);
    const blockedZones = [{ id: "blk-1", label: "Pillar", x: 14, y: 10, width: 3, length: 3 }];

    const options = generateTopLayouts({
      floor: "B1",
      boundary,
      gates,
      blockedZones,
      requestedTwoWheelerPercent: 40,
      dimensions: DEFAULT_PLANNER_DIMENSIONS,
      tariffs: DEFAULT_TARIFFS,
    });

    expect(options).toHaveLength(3);
    for (const opt of options) {
      const check = validateLayoutSpots(opt.spots, boundary, blockedZones);
      expect(check.outOfBoundsIds).toEqual([]);
      expect(check.overlappingIds).toEqual([]);
      expect(check.blockedIds).toEqual([]);

      expect(opt.bikeCount).toBe(opt.spots.filter((s) => s.category === "two-wheeler").length);
      expect(opt.carCount).toBe(opt.spots.filter((s) => s.category === "four-wheeler").length);
      expect(opt.spots.length).toBeGreaterThan(0);
      expect(opt.allConnected).toBe(true);
      expect(opt.totalEarningsBase).toBe(
        opt.bikeCount * DEFAULT_TARIFFS["two-wheeler"].baseAmount +
          opt.carCount * DEFAULT_TARIFFS["four-wheeler"].baseAmount,
      );
      expect(opt.allocation.twoWheelerPercent).toBeLessThanOrEqual(60);
    }
  });

  it("caps bikes at 60% of usable area even when owner requests more", () => {
    const boundary = makeRectanglePolygon(28, 20);
    const options = generateTopLayouts({
      floor: "B1",
      boundary,
      gates: buildDefaultGates(boundary, 1, 1),
      blockedZones: [],
      requestedTwoWheelerPercent: 90,
      dimensions: DEFAULT_PLANNER_DIMENSIONS,
      tariffs: DEFAULT_TARIFFS,
    });

    for (const opt of options) {
      expect(opt.allocation.twoWheelerPercent).toBe(60);
    }
  });

  it("keeps every spot inside an irregular L-shaped polygon without overlap", () => {
    // L-shaped lot: 30x24 minus top-right 14x10 cutout
    const lShape = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 14 },
      { x: 16, y: 14 },
      { x: 16, y: 24 },
      { x: 0, y: 24 },
    ];
    expect(getPolygonArea(lShape)).toBeCloseTo(30 * 24 - 14 * 10, 2);

    const options = generateTopLayouts({
      floor: "B1",
      boundary: lShape,
      gates: buildDefaultGates(lShape, 1, 1),
      blockedZones: [],
      requestedTwoWheelerPercent: 35,
      dimensions: DEFAULT_PLANNER_DIMENSIONS,
      tariffs: DEFAULT_TARIFFS,
    });

    expect(options).toHaveLength(3);
    for (const opt of options) {
      const check = validateLayoutSpots(opt.spots, lShape, []);
      expect(check.outOfBoundsIds).toEqual([]);
      expect(check.overlappingIds).toEqual([]);
      expect(opt.spots.length).toBeGreaterThan(0);
    }
  });

  it("converts saved floor plans to driver-facing slots", () => {
    const boundary = makeRectanglePolygon(26, 20);
    const gates = buildDefaultGates(boundary, 1, 1);
    const options = generateTopLayouts({
      floor: "B1",
      boundary,
      gates,
      blockedZones: [],
      requestedTwoWheelerPercent: 30,
      dimensions: DEFAULT_PLANNER_DIMENSIONS,
      tariffs: DEFAULT_TARIFFS,
    });
    const best = options[0]!;
    const slots = convertPlanToDemoSlots("plan1", [
      {
        floor: "B1",
        shapeMode: "rectangle",
        lengthInput: 20,
        widthInput: 26,
        boundary,
        gates,
        blockedZones: [],
        selectedOptionId: best.id,
        chosenLayout: best,
      },
    ]);
    expect(slots).toHaveLength(best.spots.length);
    expect(slots.every((s) => s.status === "available" && s.floor === "B1")).toBe(true);
  });
});
