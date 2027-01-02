import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bike,
  CarFront,
  CheckCircle2,
  Clock3,
  Copy,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import { formatCurrency } from "@/lib/parking-domain";
import type { ServerBooking, ServerPass } from "@/lib/parkkaro-types";
import { cn } from "@/lib/utils";

function formatClock(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

function formatCountdown(ms: number) {
  const abs = Math.abs(Math.floor(ms / 1000));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `${ms < 0 ? "+" : ""}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

interface PassCardProps {
  booking: ServerBooking;
  pass: ServerPass;
  onCancelBeforeArrival?: () => void;
  onSpotTakenMove?: () => void;
  onSpotTakenRefund?: () => void;
  onPayExtraTime?: () => void;
}

export function PassCard({
  booking,
  pass,
  onCancelBeforeArrival,
  onSpotTakenMove,
  onSpotTakenRefund,
  onPayExtraTime,
}: PassCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const arrivalMs = Date.parse(booking.arrivalTimeIso);
  const lateAutoStartMs = arrivalMs + 15 * 60_000;
  const effectiveCountdownStartMs = booking.countdownStartIso
    ? Date.parse(booking.countdownStartIso)
    : booking.mode === "later" && nowMs >= lateAutoStartMs
      ? lateAutoStartMs
      : null;

  const paidEndMs =
    effectiveCountdownStartMs != null
      ? effectiveCountdownStartMs + booking.durationHours * 3_600_000
      : null;
  const remainingMs = paidEndMs != null ? paidEndMs - nowMs : null;
  const isOverstay = remainingMs != null && remainingMs < 0 && booking.status !== "completed";

  const copyBackupCode = () => {
    void navigator.clipboard?.writeText(pass.backupCode);
    toast.success(`Backup code ${pass.backupCode} copied.`);
  };

  return (
    <div className="rounded-3xl border border-pk-line bg-card p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-pk-green">
            Pass QR · One entry, one exit
          </p>
          <h3 className="text-xl font-bold text-pk-ink">{booking.lotName}</h3>
          <p className="text-xs text-pk-muted">{booking.address}</p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-bold",
            booking.status === "parked"
              ? "bg-slot-available-bg text-slot-available"
              : booking.status === "confirmed"
                ? "bg-pk-pale text-pk-green-dark"
                : booking.status === "completed"
                  ? "bg-pk-canvas text-pk-muted"
                  : "bg-slot-occupied-bg text-slot-occupied",
          )}
        >
          {booking.status === "confirmed"
            ? "Ready for entry"
            : booking.status === "parked"
              ? "Parked inside"
              : booking.status === "completed"
                ? "Exit done"
                : booking.status === "cancelled"
                  ? "Cancelled"
                  : booking.status === "no_show"
                    ? "Never arrived"
                    : "Refunded"}
        </span>
      </div>

      {/* QR + 6-character backup code */}
      <div className="grid gap-4 sm:grid-cols-[auto_1fr] items-center rounded-2xl border border-pk-line bg-pk-canvas/60 p-4">
        <div className="mx-auto rounded-2xl bg-white p-3 shadow-xs">
          <QRCodeSVG
            value={pass.qrPayload}
            size={148}
            fgColor={pass.active ? "#15463b" : "#8b9896"}
            level="M"
          />
        </div>

        <div className="space-y-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-pk-muted">
              6-character backup code
            </p>
            <div className="mt-1 flex items-center gap-2">
              <span className="rounded-xl border border-pk-line bg-white px-3.5 py-2 font-mono text-xl font-extrabold tracking-[0.22em] text-pk-green-dark">
                {pass.backupCode}
              </span>
              <button
                type="button"
                onClick={copyBackupCode}
                aria-label="Copy backup code"
                className="grid h-10 w-10 place-items-center rounded-xl border border-pk-line bg-white text-pk-muted hover:text-pk-green-dark cursor-pointer"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-pk-muted">
              No gate scanner? Tell the owner or guard this code.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1",
                pass.entryUsed
                  ? "bg-slot-available-bg text-slot-available"
                  : "bg-white border border-pk-line text-pk-muted",
              )}
            >
              <CheckCircle2 className="h-3 w-3" />
              {pass.entryUsed ? "Entry scanned" : "Entry waiting"}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1",
                pass.exitUsed
                  ? "bg-slot-available-bg text-slot-available"
                  : "bg-white border border-pk-line text-pk-muted",
              )}
            >
              <CheckCircle2 className="h-3 w-3" />
              {pass.exitUsed ? "Exit scanned" : "Exit waiting"}
            </span>
          </div>
        </div>
      </div>

      {/* Spot & countdown details */}
      <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
        <div className="rounded-2xl border border-pk-line bg-white p-3">
          <p className="text-[11px] text-pk-muted">Parking spot</p>
          <p className="mt-0.5 text-base font-bold text-pk-ink">{booking.bayNumber}</p>
          <p className="flex items-center gap-1 text-[11px] text-pk-muted">
            {booking.category === "two-wheeler" ? (
              <Bike className="h-3 w-3" />
            ) : (
              <CarFront className="h-3 w-3" />
            )}
            {booking.floor} · {booking.zone}
          </p>
        </div>
        <div className="rounded-2xl border border-pk-line bg-white p-3">
          <p className="text-[11px] text-pk-muted">Booking &amp; paid</p>
          <p className="mt-0.5 text-base font-bold text-pk-green-dark">
            {formatCurrency(booking.totalPaid)}
          </p>
          <p className="text-[11px] text-pk-muted">
            {booking.mode === "later"
              ? `Arrive ${formatClock(booking.arrivalTimeIso)} · ${formatCurrency(booking.preBookingFee)} fee`
              : `Park now · ${booking.durationHours}h`}
          </p>
        </div>
        <div
          className={cn(
            "rounded-2xl border p-3",
            isOverstay
              ? "border-slot-occupied/50 bg-slot-occupied-bg"
              : "border-pk-line bg-white",
          )}
        >
          <p className="flex items-center gap-1 text-[11px] text-pk-muted">
            <Clock3 className="h-3 w-3" />
            {isOverstay ? "Extra time running" : "Time left"}
          </p>
          <p
            className={cn(
              "mt-0.5 font-mono text-base font-bold tabular-nums",
              isOverstay ? "text-slot-occupied" : "text-pk-ink",
            )}
          >
            {remainingMs != null ? formatCountdown(remainingMs) : "Starts at scan"}
          </p>
          <p className="text-[10.5px] text-pk-muted">
            {booking.entryScannedAtIso
              ? `Started ${formatClock(booking.entryScannedAtIso)}`
              : booking.mode === "later"
                ? "Auto-starts 15 min after arrival time"
                : "Starts when scanned at gate"}
          </p>
        </div>
      </div>

      {booking.reassignedFromBay && (
        <div className="flex items-center gap-2 rounded-2xl bg-slot-reserved-bg px-3.5 py-2.5 text-xs font-medium text-slot-reserved">
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          Moved from {booking.reassignedFromBay} to free spot {booking.bayNumber}.
        </div>
      )}

      {isOverstay && onPayExtraTime && (
        <button
          type="button"
          onClick={onPayExtraTime}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-slot-occupied text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
        >
          <AlertTriangle className="h-4 w-4" />
          Pay extra time to unlock exit
        </button>
      )}

      {pass.active && booking.status !== "completed" && (
        <div className="flex flex-wrap gap-2 border-t border-pk-line pt-4">
          {booking.status === "confirmed" && onCancelBeforeArrival && (
            <button
              type="button"
              onClick={onCancelBeforeArrival}
              className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-ink hover:bg-pk-canvas cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5 text-slot-occupied" />
              Cancel booking
              {booking.preBookingFee > 0
                ? ` (refund ${formatCurrency(booking.parkingCharge)})`
                : ""}
            </button>
          )}
          {onSpotTakenMove && (
            <button
              type="button"
              onClick={onSpotTakenMove}
              className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-pk-pale/60 px-4 py-2 text-xs font-semibold text-pk-green-dark hover:bg-pk-pale cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Spot taken? Move me
            </button>
          )}
          {onSpotTakenRefund && (
            <button
              type="button"
              onClick={onSpotTakenRefund}
              className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-muted hover:text-pk-ink cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Spot taken? Full refund
            </button>
          )}
        </div>
      )}
    </div>
  );
}
