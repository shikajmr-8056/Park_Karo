import { describe, expect, it } from "vitest";

import {
  calculateParkingCharge,
  calculateVehicleAllocation,
  DEFAULT_TARIFFS,
  extendParkingSession,
  VEHICLE_BAY_DIMENSIONS,
} from "./parking-domain";

describe("parking allocation and tariff rules", () => {
  it("caps two-wheeler allocation at 60% and calculates capacity from bay dimensions", () => {
    const allocation = calculateVehicleAllocation(1_000, 75);

    expect(allocation.twoWheelerPercent).toBe(60);
    expect(allocation.twoWheelerArea).toBe(600);
    expect(allocation.fourWheelerArea).toBe(400);
    expect(allocation.twoWheelerBayArea).toBe(
      VEHICLE_BAY_DIMENSIONS.twoWheeler.width * VEHICLE_BAY_DIMENSIONS.twoWheeler.length,
    );
    expect(allocation.twoWheelerCapacity).toBe(200);
    expect(allocation.fourWheelerCapacity).toBe(32);
  });

  it("applies the base slab, incremental hourly rate, and daily maximum", () => {
    expect(calculateParkingCharge(2, DEFAULT_TARIFFS["four-wheeler"])).toBe(90);
    expect(calculateParkingCharge(6, DEFAULT_TARIFFS["four-wheeler"])).toBe(165);
    expect(calculateParkingCharge(24, DEFAULT_TARIFFS["four-wheeler"])).toBe(360);
  });

  it("extends a session by one hour and recalculates the total without exceeding one day", () => {
    expect(extendParkingSession(3, DEFAULT_TARIFFS["four-wheeler"])).toEqual({
      durationHours: 4,
      amount: 115,
    });
    expect(extendParkingSession(24, DEFAULT_TARIFFS["four-wheeler"])).toEqual({
      durationHours: 24,
      amount: 360,
    });
  });
});