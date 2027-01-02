import { DEFAULT_TARIFFS, type Tariff, type VehicleCategory } from "@/lib/parking-domain";
import type { FloorCode, SlotVisualStatus } from "@/lib/parkkaro-data";

import {
  BOOKING_GAP_BUFFER_MINS,
  PRE_BOOKING_FEE_DEFAULT,
  type ServerBooking,
  type ServerPass,
  type ServerPayment,
  type ServerPlace,
  type ServerSpot,
} from "./parkkaro-types";

export interface ParkKaroServerDb {
  places: ServerPlace[];
  bookings: ServerBooking[];
  payments: ServerPayment[];
  passes: ServerPass[];
  pendingSignatures: Record<string, { orderId: string; bookingId: string; purpose: "booking" | "extra_time"; amountRupees: number; token: string }>;
  runtimeSecret: string;
}

function buildHourlyCurve(peakLevel: "calm" | "busy" | "packed" | "sparse"): ServerPlace["hourlyHistory"] {
  const base =
    peakLevel === "packed"
      ? [35, 50, 72, 88, 94, 92, 86, 82, 88, 94, 96, 95, 92, 88, 84, 72, 58, 42]
      : peakLevel === "busy"
        ? [22, 34, 52, 68, 78, 80, 74, 65, 62, 70, 78, 84, 82, 76, 68, 54, 38, 25]
        : peakLevel === "sparse"
          ? [10, 12, 18, 24, 28, 26, 20, 18, 16, 22, 26, 28, 24, 20, 18, 15, 12, 8]
          : [14, 20, 30, 42, 48, 46, 42, 38, 36, 40, 46, 52, 50, 45, 38, 30, 22, 14];

  return base.map((avgFillPercent, idx) => ({
    hour: 6 + idx,
    avgFillPercent,
    sampleCount: peakLevel === "sparse" ? 0 : 12 + (idx % 7),
  }));
}

function buildSpots(
  lotId: string,
  floors: FloorCode[],
  pattern: SlotVisualStatus[],
): ServerSpot[] {
  return floors.flatMap((floor, fIdx) =>
    Array.from({ length: 14 }, (_, idx) => {
      const isBike = idx < 6;
      const code = isBike ? `2W-${idx + 1}` : `C-${String(idx - 5).padStart(2, "0")}`;
      const bayNumber = `${floor}-${code}`;
      const zone = isBike ? "Bike zone" : idx < 10 ? "Car zone A" : "Car zone B";
      const status = pattern[(idx + fIdx * 3) % pattern.length] ?? "available";
      return {
        id: `${lotId}-${bayNumber}`,
        lotId,
        bayNumber,
        floor,
        zone,
        category: isBike ? "two-wheeler" : "four-wheeler",
        status,
        qrPayload: `/spot/${lotId}/${bayNumber}`,
      };
    }),
  );
}

function makePlace(params: {
  id: string;
  name: string;
  area: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  hours: string;
  is24x7: boolean;
  photos: string[];
  directions: string[];
  tariffs: Record<VehicleCategory, Tariff>;
  preBookingFee?: number;
  covered: boolean;
  hasGuard: boolean;
  hasCctv: boolean;
  ownerName: string;
  gateName: string;
  floors: FloorCode[];
  spotPattern: SlotVisualStatus[];
  curve: "calm" | "busy" | "packed" | "sparse";
  totalPastBookings: number;
  expectedBusyDates?: string[];
}): ServerPlace {
  return {
    id: params.id,
    name: params.name,
    area: params.area,
    city: params.city,
    address: params.address,
    lat: params.lat,
    lng: params.lng,
    hours: params.hours,
    is24x7: params.is24x7,
    photos: params.photos,
    directions: params.directions,
    tariffs: params.tariffs,
    preBookingFee: params.preBookingFee ?? PRE_BOOKING_FEE_DEFAULT,
    gracePeriodMins: 15,
    gapBufferMins: BOOKING_GAP_BUFFER_MINS,
    amenities: {
      covered: params.covered,
      hasGuard: params.hasGuard,
      hasCctv: params.hasCctv,
    },
    expectedBusyDates: params.expectedBusyDates ?? [],
    isParkKaroPlace: true,
    isSampleData: true,
    ownerName: params.ownerName,
    gateName: params.gateName,
    floors: params.floors,
    spots: buildSpots(params.id, params.floors, params.spotPattern),
    hourlyHistory: buildHourlyCurve(params.curve),
    totalPastBookings: params.totalPastBookings,
  };
}

function createInitialSeedDb(): ParkKaroServerDb {
  const randomBytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(randomBytes);
  const runtimeSecret = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const places: ServerPlace[] = [
    // --- Mandya ParkKaro cluster (all within 1 km for Spot Radar alternatives!) ---
    makePlace({
      id: "pk-mandya-pes",
      name: "PES College Main Deck",
      area: "PES Campus Road",
      city: "Mandya",
      address: "K V Shankaragowda Rd, Mandya",
      lat: 12.5218,
      lng: 76.8951,
      hours: "6:00 AM – 10:30 PM",
      is24x7: false,
      photos: ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
      directions: [
        "Turn in from K V Shankaragowda Rd beside Main Gate.",
        "Show your Pass QR or 6-letter code to the guard.",
      ],
      tariffs: {
        "two-wheeler": { baseHours: 3, baseAmount: 25, additionalHourAmount: 10, dailyMaximum: 90 },
        "four-wheeler": { baseHours: 3, baseAmount: 70, additionalHourAmount: 20, dailyMaximum: 250 },
      },
      covered: false,
      hasGuard: true,
      hasCctv: true,
      ownerName: "Mahesh Gowda",
      gateName: "Main Gate · PES Rd",
      floors: ["B1", "B2"],
      spotPattern: ["occupied", "occupied", "reserved", "occupied", "available", "occupied"],
      curve: "packed",
      totalPastBookings: 142,
    }),
    makePlace({
      id: "pk-mandya-subash",
      name: "Subash Nagar Covered Park",
      area: "Subash Nagar",
      city: "Mandya",
      address: "2nd Cross, Subash Nagar, Mandya",
      lat: 12.5236,
      lng: 76.8974,
      hours: "Open 24×7",
      is24x7: true,
      photos: ["/images/parking-covered.jpg", "/images/parking-mixed.jpg"],
      directions: [
        "Enter from 2nd Cross beside the pharmacy.",
        "Keep right for covered car spots.",
      ],
      tariffs: {
        "two-wheeler": { baseHours: 3, baseAmount: 20, additionalHourAmount: 8, dailyMaximum: 80 },
        "four-wheeler": { baseHours: 3, baseAmount: 60, additionalHourAmount: 18, dailyMaximum: 220 },
      },
      covered: true,
      hasGuard: true,
      hasCctv: true,
      ownerName: "Lakshmi Narayana",
      gateName: "Gate 1 · Subash Nagar",
      floors: ["B1", "B2"],
      spotPattern: ["available", "available", "available", "occupied", "available", "available"],
      curve: "calm",
      totalPastBookings: 96,
    }),
    makePlace({
      id: "pk-mandya-busstand",
      name: "Mandya Central Parking",
      area: "MC Road",
      city: "Mandya",
      address: "Old MC Rd, near City Market, Mandya",
      lat: 12.5204,
      lng: 76.8992,
      hours: "5:30 AM – 11:00 PM",
      is24x7: false,
      photos: ["/images/parking-rooftop.jpg", "/images/parking-covered.jpg"],
      directions: ["Approach via Old MC Rd service lane."],
      tariffs: {
        "two-wheeler": { baseHours: 3, baseAmount: 20, additionalHourAmount: 8, dailyMaximum: 75 },
        "four-wheeler": { baseHours: 3, baseAmount: 55, additionalHourAmount: 15, dailyMaximum: 200 },
      },
      covered: true,
      hasGuard: false,
      hasCctv: true,
      ownerName: "Ramesh Shetty",
      gateName: "Market Gate",
      floors: ["B1"],
      spotPattern: ["available", "occupied", "available", "available", "available", "occupied"],
      curve: "calm",
      totalPastBookings: 78,
    }),
    makePlace({
      id: "pk-mandya-vvnagar",
      name: "VV Nagar Lot",
      area: "VV Nagar",
      city: "Mandya",
      address: "4th Main, VV Nagar, Mandya",
      lat: 12.5191,
      lng: 76.8938,
      hours: "6:00 AM – 10:00 PM",
      is24x7: false,
      photos: ["/images/parking-mixed.jpg"],
      directions: ["Turn left after VV Nagar circle."],
      tariffs: {
        "two-wheeler": { baseHours: 3, baseAmount: 15, additionalHourAmount: 5, dailyMaximum: 60 },
        "four-wheeler": { baseHours: 3, baseAmount: 50, additionalHourAmount: 15, dailyMaximum: 180 },
      },
      covered: false,
      hasGuard: true,
      hasCctv: false,
      ownerName: "Deepa Kulkarni",
      gateName: "North Gate",
      floors: ["B1"],
      spotPattern: ["available", "available", "occupied", "available", "available", "available"],
      curve: "sparse",
      totalPastBookings: 3, // Intentionally < 8 to show "Not enough past data yet"
    }),

    // --- Bengaluru ParkKaro places (matching existing lot IDs) ---
    makePlace({
      id: "indiranagar-metro",
      name: "100 Feet Road Plaza",
      area: "Indiranagar",
      city: "Bengaluru",
      address: "100 Feet Rd, near Metro Gate 2, Indiranagar",
      lat: 12.9784,
      lng: 77.6408,
      hours: "Open 24×7",
      is24x7: true,
      photos: ["/images/parking-covered.jpg", "/images/parking-mixed.jpg"],
      directions: [
        "Turn left 40m after Indiranagar Metro Gate 2.",
        "Scan your Pass QR at the entry gate.",
      ],
      tariffs: {
        "two-wheeler": { ...DEFAULT_TARIFFS["two-wheeler"], baseAmount: 30, additionalHourAmount: 10, dailyMaximum: 120 },
        "four-wheeler": { ...DEFAULT_TARIFFS["four-wheeler"] },
      },
      covered: true,
      hasGuard: true,
      hasCctv: true,
      ownerName: "Kavita Deshmukh",
      gateName: "Gate A · 100 Ft Rd",
      floors: ["B1", "B2", "B3"],
      spotPattern: ["available", "occupied", "available", "reserved", "available", "occupied"],
      curve: "busy",
      totalPastBookings: 210,
    }),
    makePlace({
      id: "indiranagar-12th",
      name: "12th Main Shaded Lot",
      area: "Indiranagar",
      city: "Bengaluru",
      address: "12th Main Rd, HAL 2nd Stage, Indiranagar",
      lat: 12.9762,
      lng: 77.6382,
      hours: "7:00 AM – 11:00 PM",
      is24x7: false,
      photos: ["/images/parking-covered.jpg"],
      directions: ["Enter beside the tree-lined lane off 12th Main."],
      tariffs: {
        "two-wheeler": { baseHours: 3, baseAmount: 25, additionalHourAmount: 10, dailyMaximum: 100 },
        "four-wheeler": { baseHours: 3, baseAmount: 80, additionalHourAmount: 20, dailyMaximum: 300 },
      },
      covered: true,
      hasGuard: true,
      hasCctv: true,
      ownerName: "Arjun Menon",
      gateName: "West Gate",
      floors: ["B1", "B2"],
      spotPattern: ["available", "available", "occupied", "available", "available", "available"],
      curve: "calm",
      totalPastBookings: 118,
    }),
    makePlace({
      id: "koramangala-block4",
      name: "80 Feet Corner Deck",
      area: "Koramangala 4th Block",
      city: "Bengaluru",
      address: "80 Feet Main Rd, opp. BDA Complex",
      lat: 12.9352,
      lng: 77.6245,
      hours: "6:00 AM – 11:30 PM",
      is24x7: false,
      photos: ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
      directions: ["Enter from the lane beside the signal."],
      tariffs: {
        "two-wheeler": { baseHours: 3, baseAmount: 35, additionalHourAmount: 12, dailyMaximum: 140 },
        "four-wheeler": { baseHours: 3, baseAmount: 80, additionalHourAmount: 25, dailyMaximum: 320 },
      },
      covered: true,
      hasGuard: true,
      hasCctv: false,
      ownerName: "Siddharth Rao",
      gateName: "Main Entry · Service Lane",
      floors: ["B1", "B2"],
      spotPattern: ["available", "occupied", "available", "available", "occupied", "available"],
      curve: "busy",
      totalPastBookings: 164,
    }),
    makePlace({
      id: "mg-road-terrace",
      name: "Church Street Terrace",
      area: "MG Road",
      city: "Bengaluru",
      address: "Off Church Street, Shanthala Nagar",
      lat: 12.9756,
      lng: 77.6066,
      hours: "7:00 AM – 11:00 PM",
      is24x7: false,
      photos: ["/images/parking-rooftop.jpg"],
      directions: ["Approach via Rest House Road."],
      tariffs: {
        "two-wheeler": { baseHours: 2, baseAmount: 25, additionalHourAmount: 10, dailyMaximum: 110 },
        "four-wheeler": { baseHours: 2, baseAmount: 75, additionalHourAmount: 30, dailyMaximum: 350 },
      },
      covered: false,
      hasGuard: false,
      hasCctv: true,
      ownerName: "Rohan Kulkarni",
      gateName: "Gate 2 · Rest House Rd",
      floors: ["B1", "B2"],
      spotPattern: ["occupied", "occupied", "available", "reserved", "occupied", "available"],
      curve: "packed",
      totalPastBookings: 84,
    }),
  ];

  // Seed one upcoming sample booking so "Free until [time]" appears immediately
  const now = Date.now();
  const sampleStart = new Date(now + 90 * 60_000);
  const sampleEnd = new Date(sampleStart.getTime() + 2 * 3_600_000);
  const sampleBufEnd = new Date(sampleEnd.getTime() + BOOKING_GAP_BUFFER_MINS * 60_000);
  const sampleBooking: ServerBooking = {
    id: "PK-SEED-1001",
    lotId: "pk-mandya-subash",
    lotName: "Subash Nagar Covered Park",
    address: "2nd Cross, Subash Nagar, Mandya",
    spotId: "pk-mandya-subash-B1-C-01",
    bayNumber: "B1-C-01",
    floor: "B1",
    zone: "Car zone A",
    category: "four-wheeler",
    plate: "KA 11 MB 4021",
    mode: "later",
    arrivalTimeIso: sampleStart.toISOString(),
    startTimeIso: sampleStart.toISOString(),
    endTimeIso: sampleEnd.toISOString(),
    bufferEndIso: sampleBufEnd.toISOString(),
    durationHours: 2,
    parkingCharge: 60,
    preBookingFee: 20,
    extraTimePaid: 0,
    totalPaid: 80,
    refundedAmount: 0,
    status: "confirmed",
    countdownStartIso: null,
    entryScannedAtIso: null,
    exitScannedAtIso: null,
    directions: "Enter from 2nd Cross beside the pharmacy. → Keep right for covered car spots.",
    createdAtIso: new Date(now - 20 * 60_000).toISOString(),
    updatedAtIso: new Date(now - 20 * 60_000).toISOString(),
    orderId: "order_seed_1001",
    passId: "PASS-SEED-1001",
  };

  const samplePass: ServerPass = {
    id: "PASS-SEED-1001",
    bookingId: "PK-SEED-1001",
    lotId: "pk-mandya-subash",
    lotName: "Subash Nagar Covered Park",
    bayNumber: "B1-C-01",
    floor: "B1",
    zone: "Car zone A",
    plate: "KA 11 MB 4021",
    category: "four-wheeler",
    backupCode: "PK7M4X",
    qrPayload: "pk-pass:PASS-SEED-1001:PK7M4X",
    entryUsed: false,
    exitUsed: false,
    entryScannedAtIso: null,
    exitScannedAtIso: null,
    active: true,
    createdAtIso: new Date(now - 20 * 60_000).toISOString(),
  };

  const samplePayment: ServerPayment = {
    id: "PAY-SEED-1001",
    bookingId: "PK-SEED-1001",
    lotName: "Subash Nagar Covered Park",
    bayNumber: "B1-C-01",
    kind: "booking",
    amount: 80,
    currency: "INR",
    status: "paid",
    provider: "test_simulator",
    orderId: "order_seed_1001",
    razorpayPaymentId: "pay_seed_1001",
    createdAtIso: new Date(now - 20 * 60_000).toISOString(),
  };

  return {
    places,
    bookings: [sampleBooking],
    payments: [samplePayment],
    passes: [samplePass],
    pendingSignatures: {},
    runtimeSecret,
  };
}

declare global {
  var __parkKaroServerDb: ParkKaroServerDb | undefined;
}

export function getServerDb(): ParkKaroServerDb {
  if (!globalThis.__parkKaroServerDb) {
    globalThis.__parkKaroServerDb = createInitialSeedDb();
  }
  return globalThis.__parkKaroServerDb;
}

export function resetServerDbForTests(): ParkKaroServerDb {
  globalThis.__parkKaroServerDb = createInitialSeedDb();
  return globalThis.__parkKaroServerDb;
}
