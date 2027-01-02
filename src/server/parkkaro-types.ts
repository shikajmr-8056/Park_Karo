import type { FloorCode, SlotVisualStatus } from "@/lib/parkkaro-data";
import type { Tariff, VehicleCategory } from "@/lib/parking-domain";

export type BookingMode = "now" | "later";

export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "parked"
  | "completed"
  | "cancelled"
  | "no_show"
  | "refunded"
  | "payment_failed";

export type PaymentKind = "booking" | "extra_time" | "refund";
export type PaymentStatus = "created" | "paid" | "failed" | "refunded";

export type RadarChanceLevel = "High" | "Medium" | "Low" | "None";

export interface ServerPlaceAmenities {
  covered: boolean;
  hasGuard: boolean;
  hasCctv: boolean;
}

export interface ServerSpot {
  id: string;
  lotId: string;
  bayNumber: string;
  floor: FloorCode;
  zone: string;
  category: VehicleCategory;
  status: SlotVisualStatus;
  qrPayload: string; // fixed Spot QR payload: /spot/<lotId>/<bayNumber>
}

export interface ServerPlace {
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
  preBookingFee: number; // default ₹20, owner editable
  gracePeriodMins: number;
  gapBufferMins: number; // fixed 10 mins
  amenities: ServerPlaceAmenities;
  expectedBusyDates: string[]; // YYYY-MM-DD
  isParkKaroPlace: boolean;
  isSampleData: boolean;
  ownerName: string;
  gateName: string;
  floors: FloorCode[];
  spots: ServerSpot[];
  /**
   * Historical hourly occupancy samples (0–100) keyed by hour (6..23) for sample/real analytics.
   * Each entry tracks how many past bookings occurred in that hour.
   */
  hourlyHistory: Array<{
    hour: number;
    avgFillPercent: number;
    sampleCount: number;
  }>;
  totalPastBookings: number;
}

export interface ServerBooking {
  id: string;
  lotId: string;
  lotName: string;
  address: string;
  spotId: string;
  bayNumber: string;
  floor: FloorCode;
  zone: string;
  category: VehicleCategory;
  plate: string;
  mode: BookingMode;
  arrivalTimeIso: string; // requested arrival
  startTimeIso: string; // slot reservation start
  endTimeIso: string; // slot reservation end (before 10m buffer)
  bufferEndIso: string; // endTime + 10 min gap buffer
  durationHours: number;
  parkingCharge: number; // base + extra hours
  preBookingFee: number; // ₹0 for Park now, owner's fee for Book for later
  extraTimePaid: number;
  totalPaid: number;
  refundedAmount: number;
  status: BookingStatus;
  countdownStartIso: string | null; // set at entry scan, or arrival+15m for late pre-booking
  entryScannedAtIso: string | null;
  exitScannedAtIso: string | null;
  directions: string;
  createdAtIso: string;
  updatedAtIso: string;
  orderId: string | null;
  passId: string | null;
  reassignedFromBay?: string | undefined;
  note?: string | undefined;
}

export interface ServerPayment {
  id: string;
  bookingId: string;
  lotName: string;
  bayNumber: string;
  kind: PaymentKind;
  amount: number;
  currency: "INR";
  status: PaymentStatus;
  provider: "razorpay_test" | "test_simulator";
  orderId: string;
  razorpayPaymentId?: string | undefined;
  razorpayRefundId?: string | undefined;
  reason?: string | undefined;
  createdAtIso: string;
}

export interface ServerPass {
  id: string;
  bookingId: string;
  lotId: string;
  lotName: string;
  bayNumber: string;
  floor: FloorCode;
  zone: string;
  plate: string;
  category: VehicleCategory;
  backupCode: string; // 6-char uppercase alphanumeric
  qrPayload: string;
  entryUsed: boolean;
  exitUsed: boolean;
  entryScannedAtIso: string | null;
  exitScannedAtIso: string | null;
  active: boolean;
  createdAtIso: string;
}

export interface RazorpayOrderView {
  orderId: string;
  amountPaise: number;
  amountRupees: number;
  currency: "INR";
  mode: "razorpay_test" | "test_simulator";
  keyId?: string | undefined; // ONLY public key_id, never key_secret
  signatureToken?: string | undefined; // server-verified nonce for test simulator
  bookingId: string;
  purpose: "booking" | "extra_time";
}

export interface SpotAvailabilityView {
  spotId: string;
  bayNumber: string;
  floor: FloorCode;
  zone: string;
  category: VehicleCategory;
  baseStatus: SlotVisualStatus;
  isAvailableForWindow: boolean;
  freeUntilIso: string | null; // null means open all day / no upcoming booking
  blockedReason: string | null;
  qrPayload: string;
}

export interface SpotRadarHourlyPoint {
  hour: number;
  label: string;
  fillPercent: number;
  chance: RadarChanceLevel;
}

export interface SpotRadarAlternative {
  lotId: string;
  name: string;
  area: string;
  distanceM: number;
  walkMins: number;
  chance: RadarChanceLevel;
  fillPercent: number;
  freeSpots: number;
  totalSpots: number;
  priceForDuration: number;
  amenities: ServerPlaceAmenities;
  rankScore: number;
}

export interface SpotRadarResult {
  lotId: string | null;
  placeName: string;
  isParkKaroPlace: boolean;
  isSampleData: boolean;
  hasEnoughData: boolean;
  dataNote: string;
  chance: RadarChanceLevel | null; // null for non-ParkKaro ("No live data")
  fillPercent: number;
  freeSpots: number;
  bookedSpots: number;
  totalSpots: number;
  expectedBusyDay: boolean;
  busyHours: string[];
  bestTimeToCome: string | null;
  hourlyChart: SpotRadarHourlyPoint[];
  alternatives: SpotRadarAlternative[];
}

export interface ReceiptBundle {
  booking: ServerBooking;
  pass: ServerPass | null;
  payments: ServerPayment[];
}

export const PRE_BOOKING_FEE_DEFAULT = 20;
export const PRE_BOOKING_MAX_HOURS_AHEAD = 2;
export const BOOKING_GAP_BUFFER_MINS = 10;
export const LATE_PREBOOKING_GRACE_MINS = 15;
export const MIN_RADAR_HISTORY_SAMPLES = 8;
