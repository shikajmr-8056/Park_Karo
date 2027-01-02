import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LogIn,
  LogOut,
  RefreshCw,
  ScanLine,
  UserX,
} from "lucide-react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/parking-domain";
import {
  cancelOrNoShowBookingServer,
  createExtraTimeOrderServer,
  getBookingsAndReceiptsServer,
  reportSpotTakenServer,
  scanPassServer,
} from "@/lib/parkkaro-api";
import type {
  RazorpayOrderView,
  ReceiptBundle,
} from "@/lib/parkkaro-types";
import { cn } from "@/lib/utils";

import { BookingCheckoutModal } from "./booking-checkout-modal";

export function OwnerScanPanel({ lotId }: { lotId?: string | undefined }) {
  const [codeInput, setCodeInput] = useState("");
  const [receipts, setReceipts] = useState<ReceiptBundle[]>([]);
  const [scanResult, setScanResult] = useState<{
    ok: boolean;
    message: string;
    bookingId?: string;
    extraDue?: number;
  } | null>(null);
  const [extraOrder, setExtraOrder] = useState<RazorpayOrderView | null>(null);
  const [extraModalOpen, setExtraModalOpen] = useState(false);

  const refresh = async () => {
    try {
      const data = await getBookingsAndReceiptsServer();
      setReceipts(data.receipts);
    } catch {
      // ignore initial offline error
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleScan = async (scanType: "entry" | "exit", explicitCode?: string) => {
    const code = (explicitCode ?? codeInput).trim();
    if (!code) {
      toast.error("Enter a Pass QR code or 6-character backup code.");
      return;
    }
    const res = await scanPassServer({
      data: { codeOrPayload: code, scanType },
    });
    if (res.ok) {
      setScanResult({ ok: true, message: res.message });
      toast.success(res.message);
      void refresh();
      return;
    }
    if ("requiresExtraPayment" in res && res.requiresExtraPayment) {
      setScanResult({
        ok: false,
        message: res.error,
        bookingId: res.booking.id,
        extraDue: res.extraAmountDue,
      });
      toast.error(res.error);
      return;
    }
    setScanResult({ ok: false, message: res.error });
    toast.error(res.error);
  };

  const handleCollectExtraTime = async (bookingId: string) => {
    const res = await createExtraTimeOrderServer({ data: { bookingId } });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setExtraOrder(res.order);
    setExtraModalOpen(true);
  };

  const handleNoShow = async (bookingId: string) => {
    const res = await cancelOrNoShowBookingServer({
      data: { bookingId, reason: "no_show" },
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Marked never arrived. Refunded ${formatCurrency(res.refundAmount)}, kept ${formatCurrency(res.keptFee)} pre-booking fee.`,
    );
    void refresh();
  };

  const handleSpotTaken = async (bookingId: string, action: "move" | "refund") => {
    const res = await reportSpotTakenServer({ data: { bookingId, action } });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if ("movedToBay" in res) {
      toast.success(`Moved driver to free spot ${res.movedToBay}.`);
    } else {
      toast.success(`Issued full refund of ${formatCurrency(res.refundAmount)}.`);
    }
    void refresh();
  };

  const visibleReceipts = lotId
    ? receipts.filter((r) => r.booking.lotId === lotId || r.booking.status === "confirmed" || r.booking.status === "parked")
    : receipts;

  return (
    <div className="space-y-5">
      {/* Scanner box for owner / guard phone */}
      <div className="rounded-3xl border border-pk-line bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-pk-ink">Scan pass at gate or on phone</h2>
            <p className="text-xs text-pk-muted">
              No gate machine? Type the 6-character backup code or paste the Pass QR code.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pk-pale px-3 py-1 text-[11px] font-semibold text-pk-green-dark">
            <ScanLine className="h-3.5 w-3.5" />
            1 entry · 1 exit
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="e.g. PK7M4X"
            className="h-12 rounded-2xl font-mono text-base font-bold tracking-[0.18em] uppercase"
          />
          <button
            type="button"
            onClick={() => void handleScan("entry")}
            className="pk-btn-gradient inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-white cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            Entry scan
          </button>
          <button
            type="button"
            onClick={() => void handleScan("exit")}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border border-pk-green-dark bg-white px-5 text-sm font-semibold text-pk-green-dark hover:bg-pk-pale cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Exit scan
          </button>
        </div>

        {scanResult && (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs font-medium",
              scanResult.ok
                ? "border-slot-available/40 bg-slot-available-bg text-slot-available"
                : "border-slot-occupied/40 bg-slot-occupied-bg text-slot-occupied",
            )}
          >
            <span className="flex items-center gap-2">
              {scanResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              {scanResult.message}
            </span>
            {scanResult.bookingId && scanResult.extraDue ? (
              <button
                type="button"
                onClick={() => void handleCollectExtraTime(scanResult.bookingId!)}
                className="rounded-full bg-slot-occupied px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Collect {formatCurrency(scanResult.extraDue)} now
              </button>
            ) : null}
          </div>
        )}
      </div>

      {/* Active passes list */}
      <div className="rounded-3xl border border-pk-line bg-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-pk-ink">Recent passes &amp; bookings</h3>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1 rounded-full border border-pk-line bg-white px-3 py-1 text-xs font-semibold text-pk-muted hover:text-pk-ink cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>

        {visibleReceipts.length === 0 ? (
          <p className="text-xs text-pk-muted">No active passes yet. Bookings will show up here.</p>
        ) : (
          <div className="space-y-3">
            {visibleReceipts.slice(0, 12).map(({ booking, pass }) => (
              <div
                key={booking.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-pk-line bg-pk-canvas/55 p-4 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-pk-ink">{booking.bayNumber}</span>
                    <span className="text-pk-muted">{booking.lotName}</span>
                    <span className="rounded-full bg-white border border-pk-line px-2 py-0.5 font-mono text-[10.5px] font-bold text-pk-green-dark">
                      {pass ? pass.backupCode : "No pass"}
                    </span>
                    <span className="rounded-full bg-pk-pale px-2 py-0.5 text-[10.5px] font-semibold text-pk-green-dark">
                      {booking.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="text-[11px] text-pk-muted">
                    {booking.plate} · {booking.mode === "later" ? "Book for later" : "Park now"} · Paid{" "}
                    {formatCurrency(booking.totalPaid)}
                    {booking.refundedAmount > 0
                      ? ` · Refunded ${formatCurrency(booking.refundedAmount)}`
                      : ""}
                  </p>
                </div>

                {pass && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!pass.entryUsed && pass.active && (
                      <button
                        type="button"
                        onClick={() => void handleScan("entry", pass.backupCode)}
                        className="rounded-full bg-pk-green-dark px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Entry
                      </button>
                    )}
                    {pass.entryUsed && !pass.exitUsed && pass.active && (
                      <button
                        type="button"
                        onClick={() => void handleScan("exit", pass.backupCode)}
                        className="rounded-full border border-pk-green-dark bg-white px-3 py-1.5 text-[11px] font-semibold text-pk-green-dark cursor-pointer"
                      >
                        Exit
                      </button>
                    )}
                    {booking.status === "confirmed" && (
                      <button
                        type="button"
                        onClick={() => void handleNoShow(booking.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-pk-line bg-white px-3 py-1.5 text-[11px] font-semibold text-pk-muted hover:text-pk-ink cursor-pointer"
                      >
                        <UserX className="h-3 w-3" /> Never arrived
                      </button>
                    )}
                    {pass.active && booking.status === "confirmed" && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSpotTaken(booking.id, "move")}
                          className="rounded-full border border-pk-line bg-pk-pale/70 px-3 py-1.5 text-[11px] font-semibold text-pk-green-dark cursor-pointer"
                        >
                          Move spot
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSpotTaken(booking.id, "refund")}
                          className="rounded-full border border-slot-occupied/30 bg-slot-occupied-bg px-3 py-1.5 text-[11px] font-semibold text-slot-occupied cursor-pointer"
                        >
                          Full refund
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <BookingCheckoutModal
        open={extraModalOpen}
        onOpenChange={setExtraModalOpen}
        order={extraOrder}
        summaryTitle="Pay extra parking time to unlock exit."
        parkingCharge={extraOrder?.amountRupees ?? 0}
        preBookingFee={0}
        onSuccess={() => {
          toast.success("Extra time paid! You can scan exit now.");
          setScanResult({ ok: true, message: "Extra time paid. Tap Exit scan again to finish." });
          void refresh();
        }}
        onFailed={(msg) => toast.error(msg)}
      />
    </div>
  );
}
