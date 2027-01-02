import { useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, Loader2, ShieldCheck, XCircle } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/parking-domain";
import {
  verifyExtraTimePaymentServer,
  verifyPaymentAndIssuePassServer,
} from "@/lib/parkkaro-api";
import type {
  RazorpayOrderView,
  ServerBooking,
  ServerPass,
  ServerPayment,
} from "@/lib/parkkaro-types";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface BookingCheckoutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: RazorpayOrderView | null;
  summaryTitle: string;
  parkingCharge: number;
  preBookingFee: number;
  onSuccess: (result: { booking: ServerBooking; pass?: ServerPass; payment: ServerPayment }) => void;
  onFailed: (message: string) => void;
}

export function BookingCheckoutModal({
  open,
  onOpenChange,
  order,
  summaryTitle,
  parkingCharge,
  preBookingFee,
  onSuccess,
  onFailed,
}: BookingCheckoutModalProps) {
  const [busy, setBusy] = useState(false);

  if (!order) return null;

  const isExtraTime = order.purpose === "extra_time";

  const handleRealRazorpay = async () => {
    if (!order.keyId) return;
    setBusy(true);
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      setBusy(false);
      onFailed("Could not open Razorpay Checkout. Check your internet connection.");
      return;
    }

    const rzp = new window.Razorpay({
      key: order.keyId,
      amount: order.amountPaise,
      currency: order.currency,
      name: "ParkKaro",
      description: summaryTitle,
      order_id: order.orderId,
      theme: { color: "#15463b" },
      handler: async (resp: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          if (isExtraTime) {
            const res = await verifyExtraTimePaymentServer({
              data: {
                bookingId: order.bookingId,
                orderId: resp.razorpay_order_id,
                amountRupees: order.amountRupees,
                paymentId: resp.razorpay_payment_id,
                signature: resp.razorpay_signature,
              },
            });
            if (!res.ok) {
              onFailed(res.error);
            } else {
              onSuccess({ booking: res.booking, payment: res.payment });
              onOpenChange(false);
            }
          } else {
            const res = await verifyPaymentAndIssuePassServer({
              data: {
                bookingId: order.bookingId,
                orderId: resp.razorpay_order_id,
                paymentId: resp.razorpay_payment_id,
                signature: resp.razorpay_signature,
              },
            });
            if (!res.ok) {
              onFailed(res.error);
            } else {
              onSuccess({ booking: res.booking, pass: res.pass, payment: res.payment });
              onOpenChange(false);
            }
          }
        } catch {
          onFailed("Could not verify payment with the server.");
        } finally {
          setBusy(false);
        }
      },
      modal: {
        ondismiss: () => {
          setBusy(false);
        },
      },
    });
    rzp.open();
  };

  const handleSimulatedPay = async (shouldFail: boolean) => {
    setBusy(true);
    try {
      if (isExtraTime) {
        if (shouldFail) {
          onFailed("Extra time payment failed — exit stays locked until paid.");
          setBusy(false);
          return;
        }
        const res = await verifyExtraTimePaymentServer({
          data: {
            bookingId: order.bookingId,
            orderId: order.orderId,
            amountRupees: order.amountRupees,
            signatureToken: order.signatureToken,
          },
        });
        if (!res.ok) {
          onFailed(res.error);
        } else {
          onSuccess({ booking: res.booking, payment: res.payment });
          onOpenChange(false);
        }
        return;
      }

      const res = await verifyPaymentAndIssuePassServer({
        data: {
          bookingId: order.bookingId,
          orderId: order.orderId,
          signatureToken: order.signatureToken,
          simulateFail: shouldFail,
          failReason: shouldFail
            ? "Test payment failed — bank declined the request."
            : undefined,
        },
      });
      if (!res.ok) {
        onFailed(res.error);
        onOpenChange(false);
      } else {
        onSuccess({ booking: res.booking, pass: res.pass, payment: res.payment });
        onOpenChange(false);
      }
    } catch {
      onFailed("Server could not confirm the payment right now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md rounded-3xl border-pk-line bg-white p-6">
        <DialogHeader>
          <div className="mb-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-pk-pale px-3 py-1 text-[11px] font-semibold text-pk-green-dark">
            <CreditCard className="h-3.5 w-3.5" />
            {order.mode === "razorpay_test" ? "Razorpay Test Mode" : "Test Payment Mode"}
          </div>
          <DialogTitle className="text-xl font-bold text-pk-ink">
            {isExtraTime ? "Pay extra time before exit" : "Pay to get your QR pass"}
          </DialogTitle>
          <DialogDescription className="text-xs text-pk-muted">{summaryTitle}</DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-2 rounded-2xl border border-pk-line bg-pk-canvas/65 p-4 text-xs">
          <div className="flex justify-between text-pk-muted">
            <span>{isExtraTime ? "Extra time charge" : "Parking charge"}</span>
            <span className="font-semibold text-pk-ink">
              {formatCurrency(isExtraTime ? order.amountRupees : parkingCharge)}
            </span>
          </div>
          {!isExtraTime && preBookingFee > 0 && (
            <div className="flex justify-between text-pk-muted">
              <span>Pre-booking fee</span>
              <span className="font-semibold text-pk-ink">{formatCurrency(preBookingFee)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-pk-line pt-2 text-sm font-bold text-pk-ink">
            <span>Total to pay</span>
            <span className="text-pk-green-dark">{formatCurrency(order.amountRupees)}</span>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-2xl bg-slot-available-bg/60 p-3 text-[11px] text-pk-ink">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-pk-green-dark" />
          <span>
            Payment is checked on our server before your Pass QR is created. Secret keys stay on the
            server.
          </span>
        </div>

        {order.mode === "razorpay_test" ? (
          <div className="mt-2 space-y-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleRealRazorpay}
              className="pk-btn-gradient flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Pay {formatCurrency(order.amountRupees)} with Razorpay (test)
            </button>
          </div>
        ) : (
          <div className="mt-2 space-y-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSimulatedPay(false)}
              className="pk-btn-gradient flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Pay {formatCurrency(order.amountRupees)} (test success)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSimulatedPay(true)}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-slot-occupied/40 bg-slot-occupied-bg text-xs font-semibold text-slot-occupied hover:opacity-90 cursor-pointer disabled:opacity-60"
            >
              <XCircle className="h-3.5 w-3.5" />
              Test failed payment (no pass issued)
            </button>
            <p className="flex items-start gap-1.5 text-[10.5px] leading-snug text-pk-muted">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              Add server keys <code className="font-mono">RAZORPAY_KEY_ID</code> and{" "}
              <code className="font-mono">RAZORPAY_KEY_SECRET</code> to switch to live Razorpay test
              checkout.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
