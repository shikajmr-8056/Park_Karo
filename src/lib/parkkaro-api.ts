import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getServerDb } from "../server/parkkaro-db";
import {
  buildNoLiveDataRadar,
  calculateBookingPrice,
  calculateExtraTimeDue,
  calculateRefundAmount,
  checkSpotWindowConflict,
  computeSpotAvailabilityList,
  computeSpotRadar,
  generateBackupCode,
  resolveCountdownStartMs,
  validateArrivalWindow,
} from "../server/parkkaro-engine";
import {
  BOOKING_GAP_BUFFER_MINS,
  type RazorpayOrderView,
  type ReceiptBundle,
  type ServerBooking,
  type ServerPass,
  type ServerPayment,
  type ServerPlace,
  type SpotAvailabilityView,
  type SpotRadarResult,
} from "@/lib/parkkaro-types";

// ---------- Server-only env & Web Crypto helpers ----------

function readServerEnv(key: string): string | undefined {
  if (typeof process !== "undefined" && process.env && process.env[key]) {
    return process.env[key];
  }
  return undefined;
}

function getRazorpayConfig() {
  const keyId = readServerEnv("RAZORPAY_KEY_ID");
  const keySecret = readServerEnv("RAZORPAY_KEY_SECRET");
  if (keyId && keySecret && keyId.startsWith("rzp_")) {
    return { mode: "razorpay_test" as const, keyId, keySecret };
  }
  return { mode: "test_simulator" as const, keyId: undefined, keySecret: undefined };
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function shortId(prefix: string): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `${prefix}-${hex}`;
}

function findOrRegisterPlace(lotId: string): ServerPlace | undefined {
  const db = getServerDb();
  return db.places.find((p) => p.id === lotId);
}

async function issueRazorpayOrder(params: {
  bookingId: string;
  amountRupees: number;
  purpose: "booking" | "extra_time";
}): Promise<RazorpayOrderView> {
  const db = getServerDb();
  const rzp = getRazorpayConfig();
  const amountPaise = Math.max(100, Math.round(params.amountRupees * 100));

  if (rzp.mode === "razorpay_test" && rzp.keyId && rzp.keySecret) {
    const basicAuth = btoa(`${rzp.keyId}:${rzp.keySecret}`);
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: `${params.bookingId}-${params.purpose}`.slice(0, 40),
        notes: { bookingId: params.bookingId, purpose: params.purpose },
      }),
    });
    if (!res.ok) {
      throw new Error("Could not start Razorpay test order. Check test keys on the server.");
    }
    const order = (await res.json()) as { id: string; amount: number };
    return {
      orderId: order.id,
      amountPaise: order.amount,
      amountRupees: params.amountRupees,
      currency: "INR",
      mode: "razorpay_test",
      keyId: rzp.keyId,
      bookingId: params.bookingId,
      purpose: params.purpose,
    };
  }

  // Test mode simulator when Razorpay keys are not yet configured on server
  const orderId = shortId("order_test");
  const token = await hmacSha256Hex(
    db.runtimeSecret,
    `${orderId}|${params.bookingId}|${params.purpose}|${params.amountRupees}`,
  );
  db.pendingSignatures[orderId] = {
    orderId,
    bookingId: params.bookingId,
    purpose: params.purpose,
    amountRupees: params.amountRupees,
    token,
  };
  return {
    orderId,
    amountPaise,
    amountRupees: params.amountRupees,
    currency: "INR",
    mode: "test_simulator",
    signatureToken: token,
    bookingId: params.bookingId,
    purpose: params.purpose,
  };
}

async function verifyRazorpayRefund(payment: ServerPayment, refundAmount: number): Promise<string> {
  const rzp = getRazorpayConfig();
  if (
    rzp.mode === "razorpay_test" &&
    rzp.keySecret &&
    rzp.keyId &&
    payment.razorpayPaymentId &&
    payment.provider === "razorpay_test"
  ) {
    try {
      const basicAuth = btoa(`${rzp.keyId}:${rzp.keySecret}`);
      const res = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpayPaymentId)}/refund`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${basicAuth}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ amount: Math.round(refundAmount * 100) }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as { id?: string };
        if (data.id) return data.id;
      }
    } catch {
      // fall through to local refund reference if network blocked
    }
  }
  return shortId("rfnd_test");
}

function issuePassForBooking(booking: ServerBooking): ServerPass {
  const db = getServerDb();
  const existing = db.passes.find((p) => p.bookingId === booking.id);
  if (existing) return existing;

  const passId = shortId("PASS");
  const backupCode = generateBackupCode();
  const pass: ServerPass = {
    id: passId,
    bookingId: booking.id,
    lotId: booking.lotId,
    lotName: booking.lotName,
    bayNumber: booking.bayNumber,
    floor: booking.floor,
    zone: booking.zone,
    plate: booking.plate,
    category: booking.category,
    backupCode,
    qrPayload: `pk-pass:${passId}:${backupCode}`,
    entryUsed: false,
    exitUsed: false,
    entryScannedAtIso: null,
    exitScannedAtIso: null,
    active: true,
    createdAtIso: new Date().toISOString(),
  };
  db.passes.unshift(pass);
  booking.passId = passId;
  return pass;
}

// ---------- Server Functions ----------

export const getPaymentModeServer = createServerFn({ method: "GET" }).handler(async () => {
  const rzp = getRazorpayConfig();
  return {
    mode: rzp.mode,
    configured: rzp.mode === "razorpay_test",
    message:
      rzp.mode === "razorpay_test"
        ? "Razorpay test mode connected on server."
        : "Test payment mode active (add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server for live Razorpay test checkout).",
  };
});

export const listPlacesServer = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerDb();
  return db.places;
});

export const getPlaceAvailabilityServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      lotId: z.string().min(1),
      arrivalTimeIso: z.string().optional(),
      durationHours: z.number().min(1).max(24).default(3),
    }),
  )
  .handler(async ({ data }): Promise<{ place: ServerPlace; spots: SpotAvailabilityView[] } | null> => {
    const db = getServerDb();
    const place = findOrRegisterPlace(data.lotId);
    if (!place) return null;
    const startMs = data.arrivalTimeIso ? Date.parse(data.arrivalTimeIso) : Date.now();
    const safeStartMs = Number.isFinite(startMs) ? startMs : Date.now();
    const spots = computeSpotAvailabilityList({
      place,
      bookings: db.bookings,
      startMs: safeStartMs,
      durationHours: data.durationHours,
    });
    return { place, spots };
  });

export const getSpotQrDetailsServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      lotId: z.string().min(1),
      bayNumber: z.string().min(1),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerDb();
    const place = findOrRegisterPlace(data.lotId);
    if (!place) return null;
    const spot = place.spots.find(
      (s) => s.bayNumber.toLowerCase() === data.bayNumber.toLowerCase(),
    );
    if (!spot) return null;
    const availability = computeSpotAvailabilityList({
      place,
      bookings: db.bookings,
      startMs: Date.now(),
      durationHours: 1,
    }).find((a) => a.spotId === spot.id);
    return { place, spot, availability: availability ?? null };
  });

export const createBookingOrderServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      lotId: z.string().min(1),
      bayNumber: z.string().min(1),
      category: z.enum(["two-wheeler", "four-wheeler"]),
      plate: z.string().min(3).max(20),
      mode: z.enum(["now", "later"]),
      arrivalTimeIso: z.string().optional(),
      durationHours: z.number().min(1).max(24),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true; booking: ServerBooking; order: RazorpayOrderView } | { ok: false; error: string }> => {
    const db = getServerDb();
    const place = findOrRegisterPlace(data.lotId);
    if (!place) return { ok: false, error: "This parking place could not be found." };

    const spot = place.spots.find((s) => s.bayNumber === data.bayNumber);
    if (!spot) return { ok: false, error: "That parking spot could not be found." };
    if (spot.category !== data.category) {
      return { ok: false, error: "Please pick a spot matching your vehicle type." };
    }

    const nowMs = Date.now();
    const requestedArrivalMs =
      data.mode === "later" && data.arrivalTimeIso ? Date.parse(data.arrivalTimeIso) : nowMs;
    const arrivalCheck = validateArrivalWindow({
      mode: data.mode,
      arrivalTimeMs: requestedArrivalMs,
      nowMs,
    });
    if (!arrivalCheck.ok) {
      return { ok: false, error: arrivalCheck.error };
    }

    const startMs = arrivalCheck.startMs;
    const durationHours = Math.max(1, Math.min(24, Math.ceil(data.durationHours)));
    const endMs = startMs + durationHours * 3_600_000;
    const bufferEndMs = endMs + BOOKING_GAP_BUFFER_MINS * 60_000;

    // Enforce double-booking & 10-min gap buffer check on server
    const conflict = checkSpotWindowConflict({
      spotId: spot.id,
      baseStatus: spot.status,
      startMs,
      endMs,
      bookings: db.bookings,
    });
    if (!conflict.available) {
      return { ok: false, error: conflict.reason };
    }

    const pricing = calculateBookingPrice({
      mode: data.mode,
      durationHours,
      tariff: place.tariffs[data.category],
      preBookingFee: place.preBookingFee,
    });

    const bookingId = shortId("PK");
    const order = await issueRazorpayOrder({
      bookingId,
      amountRupees: pricing.totalAmount,
      purpose: "booking",
    });

    const nowIso = new Date(nowMs).toISOString();
    const booking: ServerBooking = {
      id: bookingId,
      lotId: place.id,
      lotName: place.name,
      address: place.address,
      spotId: spot.id,
      bayNumber: spot.bayNumber,
      floor: spot.floor,
      zone: spot.zone,
      category: data.category,
      plate: data.plate.trim().toUpperCase(),
      mode: data.mode,
      arrivalTimeIso: new Date(startMs).toISOString(),
      startTimeIso: new Date(startMs).toISOString(),
      endTimeIso: new Date(endMs).toISOString(),
      bufferEndIso: new Date(bufferEndMs).toISOString(),
      durationHours: pricing.durationHours,
      parkingCharge: pricing.parkingCharge,
      preBookingFee: pricing.preBookingFee,
      extraTimePaid: 0,
      totalPaid: 0,
      refundedAmount: 0,
      status: "pending_payment",
      countdownStartIso: null,
      entryScannedAtIso: null,
      exitScannedAtIso: null,
      directions: place.directions.join(" → "),
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      orderId: order.orderId,
      passId: null,
    };

    db.bookings.unshift(booking);
    return { ok: true, booking, order };
  });

export const verifyPaymentAndIssuePassServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingId: z.string().min(1),
      orderId: z.string().min(1),
      paymentId: z.string().optional(),
      signature: z.string().optional(),
      signatureToken: z.string().optional(),
      simulateFail: z.boolean().optional(),
      failReason: z.string().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true; booking: ServerBooking; pass: ServerPass; payment: ServerPayment } | { ok: false; error: string; payment?: ServerPayment }> => {
    const db = getServerDb();
    const booking = db.bookings.find((b) => b.id === data.bookingId);
    if (!booking) return { ok: false, error: "Booking not found." };
    if (booking.orderId !== data.orderId) {
      return { ok: false, error: "Payment order does not match this booking." };
    }

    const rzp = getRazorpayConfig();
    const expectedAmount = booking.parkingCharge + booking.preBookingFee;

    // Explicit failure simulation or failed callback: NO pass issued, spot released!
    if (data.simulateFail) {
      booking.status = "payment_failed";
      booking.updatedAtIso = new Date().toISOString();
      const failedPayment: ServerPayment = {
        id: shortId("PAY"),
        bookingId: booking.id,
        lotName: booking.lotName,
        bayNumber: booking.bayNumber,
        kind: "booking",
        amount: expectedAmount,
        currency: "INR",
        status: "failed",
        provider: rzp.mode,
        orderId: data.orderId,
        reason: data.failReason ?? "Payment did not go through. No pass was created.",
        createdAtIso: new Date().toISOString(),
      };
      db.payments.unshift(failedPayment);
      delete db.pendingSignatures[data.orderId];
      return {
        ok: false,
        error: "Payment failed — no pass was created and the spot has been freed.",
        payment: failedPayment,
      };
    }

    // Verify signature strictly on the server BEFORE creating a pass
    let verified = false;
    let verifiedPaymentId = data.paymentId ?? shortId("pay_test");

    if (rzp.mode === "razorpay_test" && rzp.keySecret) {
      if (!data.paymentId || !data.signature) {
        return { ok: false, error: "Missing Razorpay payment confirmation." };
      }
      const expected = await hmacSha256Hex(rzp.keySecret, `${data.orderId}|${data.paymentId}`);
      verified = expected === data.signature;
      verifiedPaymentId = data.paymentId;
    } else {
      const pending = db.pendingSignatures[data.orderId];
      if (!pending || pending.bookingId !== booking.id || pending.purpose !== "booking") {
        return { ok: false, error: "Payment session expired or already used." };
      }
      const recomputed = await hmacSha256Hex(
        db.runtimeSecret,
        `${data.orderId}|${booking.id}|booking|${pending.amountRupees}`,
      );
      verified = Boolean(data.signatureToken) && data.signatureToken === recomputed;
    }

    if (!verified) {
      booking.status = "payment_failed";
      booking.updatedAtIso = new Date().toISOString();
      return { ok: false, error: "Payment could not be verified on the server. No pass was created." };
    }

    delete db.pendingSignatures[data.orderId];

    // Confirm booking + log payment + issue ONE pass
    booking.status = "confirmed";
    booking.totalPaid = expectedAmount;
    booking.updatedAtIso = new Date().toISOString();

    const payment: ServerPayment = {
      id: shortId("PAY"),
      bookingId: booking.id,
      lotName: booking.lotName,
      bayNumber: booking.bayNumber,
      kind: "booking",
      amount: expectedAmount,
      currency: "INR",
      status: "paid",
      provider: rzp.mode,
      orderId: data.orderId,
      razorpayPaymentId: verifiedPaymentId,
      createdAtIso: new Date().toISOString(),
    };
    db.payments.unshift(payment);

    // Reserve spot status on immediate Park now
    const place = findOrRegisterPlace(booking.lotId);
    const spot = place?.spots.find((s) => s.id === booking.spotId);
    if (spot && spot.status === "available") {
      spot.status = "reserved";
    }

    const pass = issuePassForBooking(booking);
    return { ok: true, booking, pass, payment };
  });

export const scanPassServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      codeOrPayload: z.string().min(4),
      scanType: z.enum(["entry", "exit"]),
      nowOverrideIso: z.string().optional(), // optional test timestamp
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerDb();
    const raw = data.codeOrPayload.trim().toUpperCase();
    const pass = db.passes.find(
      (p) =>
        p.backupCode.toUpperCase() === raw ||
        p.qrPayload.toUpperCase() === raw ||
        p.id.toUpperCase() === raw,
    );
    if (!pass) {
      return { ok: false as const, error: "Pass not found. Check the QR or 6-character code." };
    }
    const booking = db.bookings.find((b) => b.id === pass.bookingId);
    const place = findOrRegisterPlace(pass.lotId);
    if (!booking || !place) {
      return { ok: false as const, error: "Booking for this pass could not be found." };
    }
    if (!pass.active || booking.status === "cancelled" || booking.status === "refunded" || booking.status === "no_show") {
      return { ok: false as const, error: "This pass is no longer active." };
    }

    const scanMs = data.nowOverrideIso ? Date.parse(data.nowOverrideIso) : Date.now();
    const scanIso = new Date(scanMs).toISOString();

    if (data.scanType === "entry") {
      if (pass.entryUsed) {
        return { ok: false as const, error: "This pass was already used for entry." };
      }
      pass.entryUsed = true;
      pass.entryScannedAtIso = scanIso;
      booking.entryScannedAtIso = scanIso;
      // Countdown starts at entry scan, OR arrival + 15 min for late pre-bookings
      const countdownStartMs = resolveCountdownStartMs(
        {
          mode: booking.mode,
          arrivalTimeIso: booking.arrivalTimeIso,
          entryScannedAtIso: booking.mode === "later" ? null : scanIso,
          countdownStartIso: null,
        },
        scanMs,
      );
      const effectiveStartMs =
        countdownStartMs != null ? Math.min(countdownStartMs, scanMs) : scanMs;
      booking.countdownStartIso = new Date(effectiveStartMs).toISOString();
      booking.status = "parked";
      booking.updatedAtIso = scanIso;

      const spot = place.spots.find((s) => s.id === booking.spotId);
      if (spot) spot.status = "occupied";

      return {
        ok: true as const,
        message: `Entry approved for ${booking.bayNumber} (${booking.plate}). Countdown started.`,
        booking,
        pass,
      };
    }

    // EXIT scan
    if (!pass.entryUsed) {
      return { ok: false as const, error: "Scan this pass for entry before exit." };
    }
    if (pass.exitUsed) {
      return { ok: false as const, error: "This pass was already used for exit." };
    }

    // Check extra time owed before allowing exit
    const extra = calculateExtraTimeDue({
      booking,
      tariff: place.tariffs[booking.category],
      exitMs: scanMs,
    });
    if (extra.extraAmountDue > 0) {
      return {
        ok: false as const,
        requiresExtraPayment: true as const,
        extraAmountDue: extra.extraAmountDue,
        overstayMins: extra.overstayMins,
        error: `Extra time charge of ₹${extra.extraAmountDue} (${extra.overstayMins} mins extra) must be paid before exit.`,
        booking,
        pass,
      };
    }

    pass.exitUsed = true;
    pass.exitScannedAtIso = scanIso;
    pass.active = false;
    booking.exitScannedAtIso = scanIso;
    booking.status = "completed";
    booking.updatedAtIso = scanIso;

    const spot = place.spots.find((s) => s.id === booking.spotId);
    if (spot) spot.status = "available";

    // Update place historical booking count
    place.totalPastBookings += 1;

    return {
      ok: true as const,
      message: `Exit approved for ${booking.bayNumber}. Spot is now free.`,
      booking,
      pass,
    };
  });

export const createExtraTimeOrderServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingId: z.string().min(1),
      exitOverrideIso: z.string().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerDb();
    const booking = db.bookings.find((b) => b.id === data.bookingId);
    const place = booking ? findOrRegisterPlace(booking.lotId) : undefined;
    if (!booking || !place) {
      return { ok: false as const, error: "Booking not found." };
    }
    const exitMs = data.exitOverrideIso ? Date.parse(data.exitOverrideIso) : Date.now();
    const extra = calculateExtraTimeDue({
      booking,
      tariff: place.tariffs[booking.category],
      exitMs,
    });
    if (extra.extraAmountDue <= 0) {
      return { ok: false as const, error: "No extra time payment is due." };
    }
    const order = await issueRazorpayOrder({
      bookingId: booking.id,
      amountRupees: extra.extraAmountDue,
      purpose: "extra_time",
    });
    return { ok: true as const, order, extra };
  });

export const verifyExtraTimePaymentServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingId: z.string().min(1),
      orderId: z.string().min(1),
      amountRupees: z.number().min(1),
      paymentId: z.string().optional(),
      signature: z.string().optional(),
      signatureToken: z.string().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerDb();
    const booking = db.bookings.find((b) => b.id === data.bookingId);
    if (!booking) return { ok: false as const, error: "Booking not found." };
    const rzp = getRazorpayConfig();

    let verified = false;
    if (rzp.mode === "razorpay_test" && rzp.keySecret && data.paymentId && data.signature) {
      const expected = await hmacSha256Hex(rzp.keySecret, `${data.orderId}|${data.paymentId}`);
      verified = expected === data.signature;
    } else {
      const pending = db.pendingSignatures[data.orderId];
      if (pending && pending.purpose === "extra_time" && pending.bookingId === booking.id) {
        const recomputed = await hmacSha256Hex(
          db.runtimeSecret,
          `${data.orderId}|${booking.id}|extra_time|${pending.amountRupees}`,
        );
        verified = Boolean(data.signatureToken) && data.signatureToken === recomputed;
      }
    }
    if (!verified) {
      return { ok: false as const, error: "Extra time payment could not be verified." };
    }
    delete db.pendingSignatures[data.orderId];
    booking.extraTimePaid += data.amountRupees;
    booking.totalPaid += data.amountRupees;
    booking.updatedAtIso = new Date().toISOString();

    const payment: ServerPayment = {
      id: shortId("PAY"),
      bookingId: booking.id,
      lotName: booking.lotName,
      bayNumber: booking.bayNumber,
      kind: "extra_time",
      amount: data.amountRupees,
      currency: "INR",
      status: "paid",
      provider: rzp.mode,
      orderId: data.orderId,
      razorpayPaymentId: data.paymentId ?? shortId("pay_extra"),
      createdAtIso: new Date().toISOString(),
    };
    db.payments.unshift(payment);
    return { ok: true as const, booking, payment };
  });

export const cancelOrNoShowBookingServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingId: z.string().min(1),
      reason: z.enum(["cancel_before_arrival", "no_show"]),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerDb();
    const booking = db.bookings.find((b) => b.id === data.bookingId);
    if (!booking) return { ok: false as const, error: "Booking not found." };
    if (booking.status === "parked" || booking.status === "completed") {
      return { ok: false as const, error: "You can only cancel before arriving." };
    }
    if (booking.status === "cancelled" || booking.status === "no_show" || booking.status === "refunded") {
      return { ok: false as const, error: "This booking is already cancelled or refunded." };
    }

    const { refundAmount, keptFee } = calculateRefundAmount({
      reason: data.reason,
      parkingCharge: booking.parkingCharge,
      preBookingFee: booking.preBookingFee,
      extraTimePaid: booking.extraTimePaid,
      alreadyRefunded: booking.refundedAmount,
    });

    const originalPayment = db.payments.find(
      (p) => p.bookingId === booking.id && p.kind === "booking" && p.status === "paid",
    );
    const refundId =
      originalPayment && refundAmount > 0
        ? await verifyRazorpayRefund(originalPayment, refundAmount)
        : shortId("rfnd_none");

    booking.status = data.reason === "no_show" ? "no_show" : "cancelled";
    booking.refundedAmount += refundAmount;
    booking.updatedAtIso = new Date().toISOString();

    const pass = db.passes.find((p) => p.bookingId === booking.id);
    if (pass) pass.active = false;

    const place = findOrRegisterPlace(booking.lotId);
    const spot = place?.spots.find((s) => s.id === booking.spotId);
    if (spot && spot.status === "reserved") spot.status = "available";

    let refundPayment: ServerPayment | undefined;
    if (refundAmount > 0) {
      refundPayment = {
        id: shortId("PAY"),
        bookingId: booking.id,
        lotName: booking.lotName,
        bayNumber: booking.bayNumber,
        kind: "refund",
        amount: refundAmount,
        currency: "INR",
        status: "refunded",
        provider: originalPayment?.provider ?? "test_simulator",
        orderId: booking.orderId ?? shortId("order"),
        razorpayRefundId: refundId,
        reason:
          data.reason === "no_show"
            ? `Never arrived — refunded ₹${refundAmount} parking charge, kept ₹${keptFee} pre-booking fee.`
            : `Cancelled before arrival — refunded ₹${refundAmount} parking charge, kept ₹${keptFee} pre-booking fee.`,
        createdAtIso: new Date().toISOString(),
      };
      db.payments.unshift(refundPayment);
    }

    return { ok: true as const, booking, refundAmount, keptFee, refundPayment };
  });

export const reportSpotTakenServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingId: z.string().min(1),
      action: z.enum(["move", "refund"]),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerDb();
    const booking = db.bookings.find((b) => b.id === data.bookingId);
    const place = booking ? findOrRegisterPlace(booking.lotId) : undefined;
    if (!booking || !place) return { ok: false as const, error: "Booking not found." };

    if (data.action === "move") {
      const startMs = Date.parse(booking.startTimeIso);
      const endMs = Date.parse(booking.endTimeIso);
      const alt = place.spots.find(
        (s) =>
          s.id !== booking.spotId &&
          s.category === booking.category &&
          s.status === "available" &&
          checkSpotWindowConflict({
            spotId: s.id,
            baseStatus: s.status,
            startMs,
            endMs,
            bookings: db.bookings,
            ignoreBookingId: booking.id,
          }).available,
      );
      if (!alt) {
        return {
          ok: false as const,
          noFreeSpot: true as const,
          error: "No other free spot is available right now. You can take a full refund.",
        };
      }
      const oldSpot = place.spots.find((s) => s.id === booking.spotId);
      if (oldSpot) oldSpot.status = "occupied";
      alt.status = "reserved";
      booking.reassignedFromBay = booking.bayNumber;
      booking.spotId = alt.id;
      booking.bayNumber = alt.bayNumber;
      booking.floor = alt.floor;
      booking.zone = alt.zone;
      booking.updatedAtIso = new Date().toISOString();

      const pass = db.passes.find((p) => p.bookingId === booking.id);
      if (pass) {
        pass.bayNumber = alt.bayNumber;
        pass.floor = alt.floor;
        pass.zone = alt.zone;
      }
      return {
        ok: true as const,
        movedToBay: alt.bayNumber,
        booking,
        pass: pass ?? null,
      };
    }

    // Full refund because spot was taken by someone else
    const { refundAmount } = calculateRefundAmount({
      reason: "spot_taken",
      parkingCharge: booking.parkingCharge,
      preBookingFee: booking.preBookingFee,
      extraTimePaid: booking.extraTimePaid,
      alreadyRefunded: booking.refundedAmount,
    });
    const originalPayment = db.payments.find(
      (p) => p.bookingId === booking.id && p.kind === "booking" && p.status === "paid",
    );
    const refundId =
      originalPayment && refundAmount > 0
        ? await verifyRazorpayRefund(originalPayment, refundAmount)
        : shortId("rfnd_full");

    booking.status = "refunded";
    booking.refundedAmount += refundAmount;
    booking.updatedAtIso = new Date().toISOString();
    const pass = db.passes.find((p) => p.bookingId === booking.id);
    if (pass) pass.active = false;

    const refundPayment: ServerPayment = {
      id: shortId("PAY"),
      bookingId: booking.id,
      lotName: booking.lotName,
      bayNumber: booking.bayNumber,
      kind: "refund",
      amount: refundAmount,
      currency: "INR",
      status: "refunded",
      provider: originalPayment?.provider ?? "test_simulator",
      orderId: booking.orderId ?? shortId("order"),
      razorpayRefundId: refundId,
      reason: `Spot taken by someone else — full refund of ₹${refundAmount}.`,
      createdAtIso: new Date().toISOString(),
    };
    db.payments.unshift(refundPayment);
    return { ok: true as const, refundAmount, booking, refundPayment };
  });

export const updatePlaceSettingsServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      lotId: z.string().min(1),
      preBookingFee: z.number().min(0).max(200).optional(),
      covered: z.boolean().optional(),
      hasGuard: z.boolean().optional(),
      hasCctv: z.boolean().optional(),
      toggleExpectedBusyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const place = findOrRegisterPlace(data.lotId);
    if (!place) return { ok: false as const, error: "Place not found." };
    if (typeof data.preBookingFee === "number") {
      place.preBookingFee = Math.round(data.preBookingFee);
    }
    if (typeof data.covered === "boolean") place.amenities.covered = data.covered;
    if (typeof data.hasGuard === "boolean") place.amenities.hasGuard = data.hasGuard;
    if (typeof data.hasCctv === "boolean") place.amenities.hasCctv = data.hasCctv;
    if (data.toggleExpectedBusyDate) {
      const idx = place.expectedBusyDates.indexOf(data.toggleExpectedBusyDate);
      if (idx >= 0) {
        place.expectedBusyDates.splice(idx, 1);
      } else {
        place.expectedBusyDates.push(data.toggleExpectedBusyDate);
      }
    }
    return { ok: true as const, place };
  });

export const getBookingsAndReceiptsServer = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    bookings: ServerBooking[];
    passes: ServerPass[];
    payments: ServerPayment[];
    receipts: ReceiptBundle[];
  }> => {
    const db = getServerDb();
    const receipts: ReceiptBundle[] = db.bookings.map((b) => ({
      booking: b,
      pass: db.passes.find((p) => p.bookingId === b.id) ?? null,
      payments: db.payments.filter((pay) => pay.bookingId === b.id),
    }));
    return {
      bookings: db.bookings,
      passes: db.passes,
      payments: db.payments,
      receipts,
    };
  },
);

export const getSpotRadarServer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      lotId: z.string().optional(),
      placeName: z.string().min(1),
      lat: z.number().optional(),
      lng: z.number().optional(),
      arrivalTimeIso: z.string().min(1),
      durationHours: z.number().min(1).max(24),
      vehicle: z.enum(["two-wheeler", "four-wheeler"]),
    }),
  )
  .handler(async ({ data }): Promise<SpotRadarResult> => {
    const db = getServerDb();
    const targetPlace = data.lotId
      ? db.places.find((p) => p.id === data.lotId)
      : undefined;

    if (!targetPlace || !targetPlace.isParkKaroPlace) {
      return buildNoLiveDataRadar(data.placeName);
    }

    const arrivalMs = Date.parse(data.arrivalTimeIso);
    const safeArrivalMs = Number.isFinite(arrivalMs) ? arrivalMs : Date.now();
    return computeSpotRadar({
      targetPlace,
      allPlaces: db.places,
      bookings: db.bookings,
      arrivalTimeMs: safeArrivalMs,
      durationHours: data.durationHours,
      vehicle: data.vehicle,
    });
  });
