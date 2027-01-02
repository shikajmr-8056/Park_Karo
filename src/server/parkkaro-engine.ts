import { calculateParkingCharge, type Tariff, type VehicleCategory } from "@/lib/parking-domain";

import {
  BOOKING_GAP_BUFFER_MINS,
  LATE_PREBOOKING_GRACE_MINS,
  MIN_RADAR_HISTORY_SAMPLES,
  PRE_BOOKING_MAX_HOURS_AHEAD,
  type BookingMode,
  type RadarChanceLevel,
  type ServerBooking,
  type ServerPlace,
  type SpotAvailabilityView,
  type SpotRadarAlternative,
  type SpotRadarHourlyPoint,
  type SpotRadarResult,
} from "./parkkaro-types";

const ACTIVE_BOOKING_STATUSES = new Set(["pending_payment", "confirmed", "parked"]);

/**
 * Computes full price breakdown for a booking.
 * - "now" (Park now): parking charge only (pre-booking fee is ₹0)
 * - "later" (Book for later): parking charge + owner's pre-booking fee (default ₹20)
 */
export function calculateBookingPrice(params: {
  mode: BookingMode;
  durationHours: number;
  tariff: Tariff;
  preBookingFee: number;
}) {
  const safeDuration = Math.max(1, Math.min(24, Math.ceil(params.durationHours)));
  const parkingCharge = calculateParkingCharge(safeDuration, params.tariff);
  const fee = params.mode === "later" ? Math.max(0, Math.round(params.preBookingFee)) : 0;
  return {
    durationHours: safeDuration,
    parkingCharge,
    preBookingFee: fee,
    totalAmount: parkingCharge + fee,
  };
}

/**
 * Validates the 2-hour advance limit for "Book for later".
 */
export function validateArrivalWindow(params: {
  mode: BookingMode;
  arrivalTimeMs: number;
  nowMs?: number;
}): { ok: true; startMs: number } | { ok: false; error: string } {
  const nowMs = params.nowMs ?? Date.now();
  if (params.mode === "now") {
    return { ok: true, startMs: nowMs };
  }
  const diffMins = (params.arrivalTimeMs - nowMs) / 60_000;
  if (!Number.isFinite(params.arrivalTimeMs)) {
    return { ok: false, error: "Please pick a valid arrival time." };
  }
  if (diffMins < -2) {
    return { ok: false, error: "Arrival time can't be in the past. Pick a time from now onward." };
  }
  if (diffMins > PRE_BOOKING_MAX_HOURS_AHEAD * 60 + 1) {
    return {
      ok: false,
      error: "You can only book for later up to 2 hours from now.",
    };
  }
  return { ok: true, startMs: Math.max(nowMs, params.arrivalTimeMs) };
}

/**
 * Checks whether two intervals overlap, enforcing the 10-minute gap buffer between bookings.
 * Interval A reserves [aStart, aEnd + 10 min]. Interval B reserves [bStart, bEnd + 10 min].
 */
export function bookingsConflictWithGap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
  gapMins = BOOKING_GAP_BUFFER_MINS,
): boolean {
  const gapMs = gapMins * 60_000;
  return aStartMs < bEndMs + gapMs && bStartMs < aEndMs + gapMs;
}

/**
 * Checks whether a spot can be booked for [startMs, endMs] without violating
 * base status or the 10-minute gap buffer against active bookings.
 */
export function checkSpotWindowConflict(params: {
  spotId: string;
  baseStatus: "available" | "occupied" | "reserved" | "blocked";
  startMs: number;
  endMs: number;
  bookings: ServerBooking[];
  ignoreBookingId?: string;
}): { available: true } | { available: false; reason: string } {
  if (params.baseStatus === "blocked") {
    return { available: false, reason: "This spot is not in use right now." };
  }
  const blocking = params.bookings.filter(
    (b) =>
      b.spotId === params.spotId &&
      b.id !== params.ignoreBookingId &&
      ACTIVE_BOOKING_STATUSES.has(b.status),
  );
  for (const b of blocking) {
    const bStart = Date.parse(b.startTimeIso);
    const bEnd = Date.parse(b.endTimeIso);
    if (bookingsConflictWithGap(params.startMs, params.endMs, bStart, bEnd)) {
      const startLabel = formatClock(bStart);
      const bufferLabel = formatClock(bEnd + BOOKING_GAP_BUFFER_MINS * 60_000);
      return {
        available: false,
        reason: `This spot is booked ${startLabel} – ${bufferLabel} (includes 10-min gap).`,
      };
    }
  }
  if (params.baseStatus === "occupied" && blocking.length === 0) {
    // Spot physically occupied right now — block immediate Park now overlapping current hour
    const nowMs = Date.now();
    if (params.startMs <= nowMs + 15 * 60_000) {
      return { available: false, reason: "A vehicle is currently parked in this spot." };
    }
  }
  return { available: true };
}

/**
 * Computes "Free until [time]" for each spot in a place for a requested window.
 */
export function computeSpotAvailabilityList(params: {
  place: ServerPlace;
  bookings: ServerBooking[];
  startMs: number;
  durationHours: number;
}): SpotAvailabilityView[] {
  const endMs = params.startMs + Math.max(1, params.durationHours) * 3_600_000;
  return params.place.spots.map((spot) => {
    const activeForSpot = params.bookings
      .filter((b) => b.spotId === spot.id && ACTIVE_BOOKING_STATUSES.has(b.status))
      .sort((a, b) => Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso));

    const conflict = checkSpotWindowConflict({
      spotId: spot.id,
      baseStatus: spot.status,
      startMs: params.startMs,
      endMs,
      bookings: params.bookings,
    });

    // Next booking starting after startMs (so user sees "Free until 2:30 PM")
    const nextUpcoming = activeForSpot.find((b) => Date.parse(b.startTimeIso) > params.startMs);
    const freeUntilIso =
      nextUpcoming && spot.status !== "blocked"
        ? new Date(Date.parse(nextUpcoming.startTimeIso) - BOOKING_GAP_BUFFER_MINS * 60_000).toISOString()
        : null;

    return {
      spotId: spot.id,
      bayNumber: spot.bayNumber,
      floor: spot.floor,
      zone: spot.zone,
      category: spot.category,
      baseStatus: spot.status,
      isAvailableForWindow: conflict.available,
      freeUntilIso,
      blockedReason: conflict.available ? null : conflict.reason,
      qrPayload: spot.qrPayload,
    };
  });
}

/**
 * Resolves the effective countdown start time for a booking.
 * - Normal arrival: starts at entry scan time.
 * - Late pre-booking (no entry scan by arrival + 15 min): auto-starts at arrival + 15 min.
 */
export function resolveCountdownStartMs(
  booking: Pick<
    ServerBooking,
    "mode" | "arrivalTimeIso" | "entryScannedAtIso" | "countdownStartIso"
  >,
  nowMs = Date.now(),
): number | null {
  if (booking.entryScannedAtIso) return Date.parse(booking.entryScannedAtIso);
  if (booking.countdownStartIso) return Date.parse(booking.countdownStartIso);
  if (booking.mode === "later") {
    const autoStartMs =
      Date.parse(booking.arrivalTimeIso) + LATE_PREBOOKING_GRACE_MINS * 60_000;
    if (nowMs >= autoStartMs) return autoStartMs;
  }
  return null;
}

/**
 * Calculates extra time (overstay) owed at exit or right now.
 * Gives a 0-min grace on paid duration beyond the server-configured countdown start.
 */
export function calculateExtraTimeDue(params: {
  booking: Pick<
    ServerBooking,
    | "mode"
    | "arrivalTimeIso"
    | "entryScannedAtIso"
    | "countdownStartIso"
    | "durationHours"
    | "parkingCharge"
    | "extraTimePaid"
  >;
  tariff: Tariff;
  exitMs?: number;
}) {
  const exitMs = params.exitMs ?? Date.now();
  const countdownStartMs = resolveCountdownStartMs(params.booking, exitMs);
  if (countdownStartMs == null) {
    return { overstayMins: 0, extraHours: 0, extraAmountDue: 0, totalExpectedCharge: params.booking.parkingCharge };
  }
  const paidEndMs = countdownStartMs + params.booking.durationHours * 3_600_000;
  const overstayMins = Math.max(0, Math.floor((exitMs - paidEndMs) / 60_000));
  if (overstayMins <= 0) {
    return { overstayMins: 0, extraHours: 0, extraAmountDue: 0, totalExpectedCharge: params.booking.parkingCharge };
  }
  const elapsedHours = (exitMs - countdownStartMs) / 3_600_000;
  const totalExpectedCharge = calculateParkingCharge(elapsedHours, params.tariff);
  const alreadyCovered = params.booking.parkingCharge + params.booking.extraTimePaid;
  const extraAmountDue = Math.max(0, totalExpectedCharge - alreadyCovered);
  const extraHours = Math.max(1, Math.ceil(overstayMins / 60));
  return { overstayMins, extraHours, extraAmountDue, totalExpectedCharge };
}

/**
 * Refund policy:
 * - Cancel before arrival OR Never arrive (no-show): refund parking charge, keep pre-booking fee.
 * - Spot taken by someone else (owner/platform issue): full refund (parking charge + pre-booking fee).
 */
export function calculateRefundAmount(params: {
  reason: "cancel_before_arrival" | "no_show" | "spot_taken";
  parkingCharge: number;
  preBookingFee: number;
  extraTimePaid: number;
  alreadyRefunded: number;
}): { refundAmount: number; keptFee: number } {
  if (params.reason === "spot_taken") {
    const gross = params.parkingCharge + params.preBookingFee + params.extraTimePaid;
    return {
      refundAmount: Math.max(0, gross - params.alreadyRefunded),
      keptFee: 0,
    };
  }
  // cancel_before_arrival or no_show: refund parking charge, keep pre-booking fee
  return {
    refundAmount: Math.max(0, params.parkingCharge - params.alreadyRefunded),
    keptFee: Math.max(0, params.preBookingFee),
  };
}

export function getChanceLevel(fillPercent: number): RadarChanceLevel {
  if (fillPercent >= 100) return "None";
  if (fillPercent > 85) return "Low";
  if (fillPercent >= 60) return "Medium";
  return "High";
}

function chanceRank(chance: RadarChanceLevel): number {
  if (chance === "High") return 3;
  if (chance === "Medium") return 2;
  if (chance === "Low") return 1;
  return 0;
}

export function haversineDistanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? "PM" : "AM";
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${hr12} ${suffix}`;
}

export function formatClock(ms: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(new Date(ms));
}

/**
 * Generates a 6-character readable backup code (no confusing 0/O or 1/I).
 */
export function generateBackupCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

/**
 * Computes Spot Radar prediction for a ParkKaro place from past + current bookings,
 * owner's "Expected busy" dates, and ranks up to 3 better ParkKaro alternatives within 1 km.
 */
export function computeSpotRadar(params: {
  targetPlace: ServerPlace;
  allPlaces: ServerPlace[];
  bookings: ServerBooking[];
  arrivalTimeMs: number;
  durationHours: number;
  vehicle: VehicleCategory;
}): SpotRadarResult {
  const { targetPlace, allPlaces, bookings, arrivalTimeMs, durationHours, vehicle } = params;
  const dateKey = new Date(arrivalTimeMs).toISOString().slice(0, 10);
  const targetHour = new Date(arrivalTimeMs).getHours();
  const safeDuration = Math.max(1, Math.min(24, Math.ceil(durationHours)));
  const endMs = arrivalTimeMs + safeDuration * 3_600_000;

  const estimatePlaceAtHour = (place: ServerPlace, hour: number) => {
    const vehicleSpots = place.spots.filter(
      (s) => s.category === vehicle && s.status !== "blocked",
    );
    const total = vehicleSpots.length;
    if (total === 0) {
      return { fillPercent: 100, freeSpots: 0, bookedSpots: 0, totalSpots: 0, chance: "None" as RadarChanceLevel };
    }

    const windowStart = new Date(arrivalTimeMs);
    windowStart.setHours(hour, 0, 0, 0);
    const wStartMs = windowStart.getTime();
    const wEndMs = wStartMs + safeDuration * 3_600_000;

    // Live active bookings overlapping this hour
    const liveBookedCount = vehicleSpots.filter((spot) =>
      bookings.some(
        (b) =>
          b.lotId === place.id &&
          b.spotId === spot.id &&
          ACTIVE_BOOKING_STATUSES.has(b.status) &&
          bookingsConflictWithGap(wStartMs, wEndMs, Date.parse(b.startTimeIso), Date.parse(b.endTimeIso)),
      ),
    ).length;

    const currentlyOccupied = vehicleSpots.filter((s) => s.status === "occupied").length;
    const liveLoadCount = Math.max(liveBookedCount, Math.round(currentlyOccupied * 0.65));
    const livePct = Math.round((liveLoadCount / total) * 100);

    const expectedBusy = place.expectedBusyDates.includes(dateKey);
    const hasHistory = place.totalPastBookings >= MIN_RADAR_HISTORY_SAMPLES;
    const historyRow = place.hourlyHistory.find((h) => h.hour === hour);

    let blendedPct = livePct;
    if (hasHistory && historyRow) {
      blendedPct = Math.round(historyRow.avgFillPercent * 0.65 + livePct * 0.35);
    }
    if (expectedBusy) {
      blendedPct = Math.min(100, blendedPct + 25);
    }

    const bookedSpots = Math.min(total, Math.max(liveBookedCount, Math.round((blendedPct / 100) * total)));
    const freeSpots = Math.max(0, total - bookedSpots);
    const fillPercent = Math.min(100, Math.max(0, freeSpots === 0 ? 100 : Math.round((bookedSpots / total) * 100)));

    return {
      fillPercent,
      freeSpots,
      bookedSpots,
      totalSpots: total,
      chance: getChanceLevel(fillPercent),
    };
  };

  const hasEnoughData = targetPlace.totalPastBookings >= MIN_RADAR_HISTORY_SAMPLES;
  const expectedBusyDay = targetPlace.expectedBusyDates.includes(dateKey);
  const current = estimatePlaceAtHour(targetPlace, targetHour);

  // Hourly chart 6 AM – 11 PM
  const hourlyChart: SpotRadarHourlyPoint[] = [];
  for (let h = 6; h <= 23; h++) {
    const est = estimatePlaceAtHour(targetPlace, h);
    hourlyChart.push({
      hour: h,
      label: formatHourLabel(h),
      fillPercent: est.fillPercent,
      chance: est.chance,
    });
  }

  const busyHours = hourlyChart
    .filter((pt) => pt.fillPercent >= 75)
    .map((pt) => pt.label);

  const bestCandidate = [...hourlyChart].sort((a, b) => a.fillPercent - b.fillPercent)[0];
  const bestTimeToCome =
    bestCandidate && bestCandidate.fillPercent < 85
      ? `${bestCandidate.label} (${100 - bestCandidate.fillPercent}% open)`
      : null;

  // Suggest up to 3 better ParkKaro places within 1 km when chance is not High
  const alternatives: SpotRadarAlternative[] = [];
  if (current.chance !== "High") {
    for (const candidate of allPlaces) {
      if (candidate.id === targetPlace.id || !candidate.isParkKaroPlace) continue;
      const distM = haversineDistanceM(
        targetPlace.lat,
        targetPlace.lng,
        candidate.lat,
        candidate.lng,
      );
      if (distM > 1000) continue;

      const est = estimatePlaceAtHour(candidate, targetHour);
      if (est.freeSpots === 0) continue;
      if (chanceRank(est.chance) < chanceRank(current.chance) && est.fillPercent >= current.fillPercent) {
        continue;
      }

      const price = calculateParkingCharge(safeDuration, candidate.tariffs[vehicle]);
      const amenityBonus =
        (candidate.amenities.covered ? 12 : 0) +
        (candidate.amenities.hasGuard ? 8 : 0) +
        (candidate.amenities.hasCctv ? 8 : 0);
      // Ranking: chance > walk time > covered/guard/CCTV > price
      const rankScore =
        chanceRank(est.chance) * 1000 +
        (1000 - distM) * 0.4 +
        amenityBonus -
        price * 0.5;

      alternatives.push({
        lotId: candidate.id,
        name: candidate.name,
        area: candidate.area,
        distanceM: distM,
        walkMins: Math.max(1, Math.round(distM / 78)),
        chance: est.chance,
        fillPercent: est.fillPercent,
        freeSpots: est.freeSpots,
        totalSpots: est.totalSpots,
        priceForDuration: price,
        amenities: candidate.amenities,
        rankScore,
      });
    }
    alternatives.sort((a, b) => b.rankScore - a.rankScore);
  }

  // Exact live spot count for [arrivalTimeMs, endMs]
  const exactLiveFree = targetPlace.spots.filter(
    (s) =>
      s.category === vehicle &&
      checkSpotWindowConflict({
        spotId: s.id,
        baseStatus: s.status,
        startMs: arrivalTimeMs,
        endMs,
        bookings,
      }).available,
  ).length;

  const dataNote = hasEnoughData
    ? expectedBusyDay
      ? "Owner marked this day as Expected busy. Estimate uses past bookings, current bookings, and today's busy flag."
      : "Estimate uses past bookings and current bookings."
    : "Not enough past data yet — showing live bookings only.";

  return {
    lotId: targetPlace.id,
    placeName: targetPlace.name,
    isParkKaroPlace: targetPlace.isParkKaroPlace,
    isSampleData: targetPlace.isSampleData,
    hasEnoughData,
    dataNote,
    chance: current.chance,
    fillPercent: current.fillPercent,
    freeSpots: hasEnoughData ? current.freeSpots : exactLiveFree,
    bookedSpots: hasEnoughData ? current.bookedSpots : Math.max(0, current.totalSpots - exactLiveFree),
    totalSpots: current.totalSpots,
    expectedBusyDay,
    busyHours,
    bestTimeToCome,
    hourlyChart,
    alternatives: alternatives.slice(0, 3),
  };
}

/**
 * Returns a "No live data" Radar result for non-ParkKaro places (e.g. raw OSM results).
 */
export function buildNoLiveDataRadar(placeName: string): SpotRadarResult {
  return {
    lotId: null,
    placeName,
    isParkKaroPlace: false,
    isSampleData: false,
    hasEnoughData: false,
    dataNote: "No live data — this place is not yet on ParkKaro.",
    chance: null,
    fillPercent: 0,
    freeSpots: 0,
    bookedSpots: 0,
    totalSpots: 0,
    expectedBusyDay: false,
    busyHours: [],
    bestTimeToCome: null,
    hourlyChart: [],
    alternatives: [],
  };
}
