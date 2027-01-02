import { describe, expect, it } from "vitest";

import { DEFAULT_TARIFFS } from "@/lib/parking-domain";

import { getServerDb, resetServerDbForTests } from "./parkkaro-db";
import {
  bookingsConflictWithGap,
  buildNoLiveDataRadar,
  calculateBookingPrice,
  calculateExtraTimeDue,
  calculateRefundAmount,
  checkSpotWindowConflict,
  computeSpotRadar,
  generateBackupCode,
  getChanceLevel,
  resolveCountdownStartMs,
  validateArrivalWindow,
} from "./parkkaro-engine";

describe("ParkKaro booking & radar engine", () => {
  it("enforces the 2-hour advance limit for Book for later", () => {
    const now = Date.parse("2027-01-02T10:00:00.000Z");

    const okWithin = validateArrivalWindow({
      mode: "later",
      arrivalTimeMs: now + 90 * 60_000,
      nowMs: now,
    });
    expect(okWithin.ok).toBe(true);

    const okExact = validateArrivalWindow({
      mode: "later",
      arrivalTimeMs: now + 120 * 60_000,
      nowMs: now,
    });
    expect(okExact.ok).toBe(true);

    const tooFar = validateArrivalWindow({
      mode: "later",
      arrivalTimeMs: now + 125 * 60_000,
      nowMs: now,
    });
    expect(tooFar.ok).toBe(false);
    if (!tooFar.ok) {
      expect(tooFar.error).toContain("2 hours");
    }
  });

  it("adds pre-booking fee only for Book for later", () => {
    const nowPrice = calculateBookingPrice({
      mode: "now",
      durationHours: 3,
      tariff: DEFAULT_TARIFFS["four-wheeler"],
      preBookingFee: 20,
    });
    expect(nowPrice.preBookingFee).toBe(0);
    expect(nowPrice.totalAmount).toBe(90);

    const laterPrice = calculateBookingPrice({
      mode: "later",
      durationHours: 3,
      tariff: DEFAULT_TARIFFS["four-wheeler"],
      preBookingFee: 25,
    });
    expect(laterPrice.preBookingFee).toBe(25);
    expect(laterPrice.totalAmount).toBe(115);
  });

  it("blocks double booking and enforces the 10-minute gap buffer", () => {
    const startA = Date.parse("2027-01-02T10:00:00.000Z");
    const endA = Date.parse("2027-01-02T12:00:00.000Z");

    // Overlapping directly
    expect(
      bookingsConflictWithGap(
        startA,
        endA,
        Date.parse("2027-01-02T11:00:00.000Z"),
        Date.parse("2027-01-02T13:00:00.000Z"),
      ),
    ).toBe(true);

    // Only 5-minute gap (violates 10-minute buffer)
    expect(
      bookingsConflictWithGap(
        startA,
        endA,
        Date.parse("2027-01-02T12:05:00.000Z"),
        Date.parse("2027-01-02T14:00:00.000Z"),
      ),
    ).toBe(true);

    // Exact 10-minute gap is allowed
    expect(
      bookingsConflictWithGap(
        startA,
        endA,
        Date.parse("2027-01-02T12:10:00.000Z"),
        Date.parse("2027-01-02T14:00:00.000Z"),
      ),
    ).toBe(false);

    const db = resetServerDbForTests();
    const seed = db.bookings[0]!;
    const conflict = checkSpotWindowConflict({
      spotId: seed.spotId,
      baseStatus: "available",
      startMs: Date.parse(seed.endTimeIso) + 5 * 60_000,
      endMs: Date.parse(seed.endTimeIso) + 65 * 60_000,
      bookings: db.bookings,
    });
    expect(conflict.available).toBe(false);
  });

  it("starts countdown at entry scan, or arrival + 15 mins for late pre-bookings", () => {
    const arrivalMs = Date.parse("2027-01-02T10:00:00.000Z");
    const entryOnTimeMs = Date.parse("2027-01-02T10:05:00.000Z");
    const lateCheckMs = Date.parse("2027-01-02T10:25:00.000Z");

    // Normal entry scan
    expect(
      resolveCountdownStartMs(
        {
          mode: "now",
          arrivalTimeIso: new Date(arrivalMs).toISOString(),
          entryScannedAtIso: new Date(entryOnTimeMs).toISOString(),
          countdownStartIso: null,
        },
        lateCheckMs,
      ),
    ).toBe(entryOnTimeMs);

    // Late pre-booking with no entry scan past 15 mins -> auto-starts at arrival + 15m
    expect(
      resolveCountdownStartMs(
        {
          mode: "later",
          arrivalTimeIso: new Date(arrivalMs).toISOString(),
          entryScannedAtIso: null,
          countdownStartIso: null,
        },
        lateCheckMs,
      ),
    ).toBe(arrivalMs + 15 * 60_000);
  });

  it("computes extra time charges owed before exit", () => {
    const startMs = Date.parse("2027-01-02T10:00:00.000Z");
    const exitAfter4h10m = startMs + (4 * 60 + 10) * 60_000;

    const extra = calculateExtraTimeDue({
      booking: {
        mode: "now",
        arrivalTimeIso: new Date(startMs).toISOString(),
        entryScannedAtIso: new Date(startMs).toISOString(),
        countdownStartIso: new Date(startMs).toISOString(),
        durationHours: 3,
        parkingCharge: 90,
        extraTimePaid: 0,
      },
      tariff: DEFAULT_TARIFFS["four-wheeler"],
      exitMs: exitAfter4h10m,
    });
    expect(extra.overstayMins).toBe(70);
    // 5 billable hours = 90 + (2 * 25) = 140 -> ₹50 owed
    expect(extra.extraAmountDue).toBe(50);

    // After paying extra ₹50, amount due drops to 0
    const cleared = calculateExtraTimeDue({
      booking: {
        mode: "now",
        arrivalTimeIso: new Date(startMs).toISOString(),
        entryScannedAtIso: new Date(startMs).toISOString(),
        countdownStartIso: new Date(startMs).toISOString(),
        durationHours: 3,
        parkingCharge: 90,
        extraTimePaid: 50,
      },
      tariff: DEFAULT_TARIFFS["four-wheeler"],
      exitMs: exitAfter4h10m,
    });
    expect(cleared.extraAmountDue).toBe(0);
  });

  it("applies correct refund rules for cancel, no-show, and spot taken", () => {
    const cancel = calculateRefundAmount({
      reason: "cancel_before_arrival",
      parkingCharge: 90,
      preBookingFee: 20,
      extraTimePaid: 0,
      alreadyRefunded: 0,
    });
    expect(cancel.refundAmount).toBe(90);
    expect(cancel.keptFee).toBe(20);

    const noShow = calculateRefundAmount({
      reason: "no_show",
      parkingCharge: 90,
      preBookingFee: 20,
      extraTimePaid: 0,
      alreadyRefunded: 0,
    });
    expect(noShow.refundAmount).toBe(90);
    expect(noShow.keptFee).toBe(20);

    const spotTaken = calculateRefundAmount({
      reason: "spot_taken",
      parkingCharge: 90,
      preBookingFee: 20,
      extraTimePaid: 0,
      alreadyRefunded: 0,
    });
    expect(spotTaken.refundAmount).toBe(110);
    expect(spotTaken.keptFee).toBe(0);
  });

  it("generates valid 6-character backup codes for Pass QR", () => {
    const code = generateBackupCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it("computes Spot Radar chances, Expected busy lift, sparse notice, and ranked 1 km alternatives", () => {
    expect(getChanceLevel(40)).toBe("High");
    expect(getChanceLevel(70)).toBe("Medium");
    expect(getChanceLevel(90)).toBe("Low");
    expect(getChanceLevel(100)).toBe("None");

    const db = getServerDb();
    const pes = db.places.find((p) => p.id === "pk-mandya-pes")!;
    const vvNagar = db.places.find((p) => p.id === "pk-mandya-vvnagar")!;

    // Busy midday hour at PES College -> should NOT be High and should suggest up to 3 Mandya alternatives within 1 km
    const midday = Date.parse("2027-01-03T05:30:00.000Z"); // 11:00 AM IST
    const radar = computeSpotRadar({
      targetPlace: pes,
      allPlaces: db.places,
      bookings: db.bookings,
      arrivalTimeMs: midday,
      durationHours: 2,
      vehicle: "four-wheeler",
    });
    expect(radar.isParkKaroPlace).toBe(true);
    expect(radar.isSampleData).toBe(true);
    expect(radar.hasEnoughData).toBe(true);
    expect(radar.hourlyChart.length).toBe(18);
    expect(radar.alternatives.length).toBeGreaterThan(0);
    expect(radar.alternatives.length).toBeLessThanOrEqual(3);
    expect(radar.alternatives.every((a) => a.distanceM <= 1000)).toBe(true);

    // Sparse data place warns honestly
    const sparseRadar = computeSpotRadar({
      targetPlace: vvNagar,
      allPlaces: db.places,
      bookings: db.bookings,
      arrivalTimeMs: midday,
      durationHours: 2,
      vehicle: "four-wheeler",
    });
    expect(sparseRadar.hasEnoughData).toBe(false);
    expect(sparseRadar.dataNote.toLowerCase()).toContain("not enough past data");

    // Non-ParkKaro place returns No live data
    const external = buildNoLiveDataRadar("Some Random Street");
    expect(external.isParkKaroPlace).toBe(false);
    expect(external.chance).toBeNull();
    expect(external.dataNote).toContain("No live data");
  });
});
