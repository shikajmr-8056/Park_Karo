import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bike,
  CarFront,
  CheckCircle2,
  CreditCard,
  Loader2,
  MapPin,
  Minus,
  Plus,
} from "lucide-react";
import { toast } from "sonner";

import { BookingCheckoutModal } from "@/components/parkkaro/booking-checkout-modal";
import { PassCard } from "@/components/parkkaro/pass-card";
import { ParkKaroLogo } from "@/components/parkkaro/parkkaro-shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { calculateParkingCharge, formatCurrency } from "@/lib/parking-domain";
import { loadActiveVehicle } from "@/lib/seeker-store";
import {
  createBookingOrderServer,
  getSpotQrDetailsServer,
} from "@/lib/parkkaro-api";
import type {
  RazorpayOrderView,
  ServerBooking,
  ServerPass,
  ServerPlace,
  ServerSpot,
  SpotAvailabilityView,
} from "@/lib/parkkaro-types";

export const Route = createFileRoute("/spot/$lotId/$bayCode")({
  head: () => ({
    meta: [
      { title: "Park now — ParkKaro" },
      { name: "description", content: "Scanned a parking spot QR? Pay and park right now." },
    ],
  }),
  component: SpotQrParkNowPage,
});

function SpotQrParkNowPage() {
  const { lotId, bayCode } = Route.useParams();
  const [loading, setLoading] = useState(true);
  const [place, setPlace] = useState<ServerPlace | null>(null);
  const [spot, setSpot] = useState<ServerSpot | null>(null);
  const [availability, setAvailability] = useState<SpotAvailabilityView | null>(null);

  const [plate, setPlate] = useState("KA 03 MQ 4821");
  const [durationHours, setDurationHours] = useState(2);
  const [creatingOrder, setCreatingOrder] = useState(false);

  const [order, setOrder] = useState<RazorpayOrderView | null>(null);
  const [pendingBooking, setPendingBooking] = useState<ServerBooking | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [issuedPass, setIssuedPass] = useState<{ booking: ServerBooking; pass: ServerPass } | null>(
    null,
  );

  useEffect(() => {
    const vehicle = loadActiveVehicle();
    if (vehicle.plate) setPlate(vehicle.plate);

    const load = async () => {
      setLoading(true);
      try {
        const res = await getSpotQrDetailsServer({ data: { lotId, bayNumber: bayCode } });
        if (res) {
          setPlace(res.place);
          setSpot(res.spot);
          setAvailability(res.availability);
        }
      } catch {
        toast.error("Could not load this parking spot right now.");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [lotId, bayCode]);

  const price =
    place && spot ? calculateParkingCharge(durationHours, place.tariffs[spot.category]) : 0;

  const handleParkNow = async () => {
    if (!place || !spot) return;
    if (!plate.trim()) {
      toast.error("Please enter your vehicle number.");
      return;
    }
    setCreatingOrder(true);
    try {
      const res = await createBookingOrderServer({
        data: {
          lotId: place.id,
          bayNumber: spot.bayNumber,
          category: spot.category,
          plate: plate.trim(),
          mode: "now",
          durationHours,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setPendingBooking(res.booking);
      setOrder(res.order);
      setCheckoutOpen(true);
    } catch {
      toast.error("Could not start payment. Please try again.");
    } finally {
      setCreatingOrder(false);
    }
  };

  return (
    <div className="min-h-screen bg-pk-canvas pb-12 text-pk-ink">
      <header className="border-b border-pk-line bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between px-4">
          <Link to="/" aria-label="ParkKaro home">
            <ParkKaroLogo size="sm" />
          </Link>
          <Link
            to="/seeker"
            className="inline-flex items-center gap-1 rounded-full border border-pk-line bg-white px-3.5 py-1.5 text-xs font-semibold text-pk-ink hover:bg-pk-canvas"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Find spots
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-6 space-y-5">
        {loading ? (
          <div className="grid place-items-center rounded-3xl border border-pk-line bg-card p-12 text-sm text-pk-muted">
            <Loader2 className="mb-2 h-5 w-5 animate-spin text-pk-green-dark" />
            Checking this parking spot…
          </div>
        ) : !place || !spot ? (
          <div className="rounded-3xl border border-pk-line bg-card p-8 text-center space-y-3">
            <h1 className="text-lg font-bold text-pk-ink">Spot not found</h1>
            <p className="text-xs text-pk-muted">
              This Spot QR does not match an active parking spot.
            </p>
            <Link
              to="/seeker"
              className="inline-flex rounded-full bg-pk-green-dark px-5 py-2.5 text-xs font-semibold text-white"
            >
              Browse nearby parking
            </Link>
          </div>
        ) : issuedPass ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-2xl border border-slot-available/40 bg-slot-available-bg px-4 py-3 text-xs font-semibold text-slot-available">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Payment confirmed! Your Pass QR is ready below.
            </div>
            <PassCard booking={issuedPass.booking} pass={issuedPass.pass} />
            <Link
              to="/seeker"
              search={{ tab: "pass" }}
              className="flex h-11 w-full items-center justify-center rounded-full border border-pk-green-dark bg-white text-sm font-semibold text-pk-green-dark hover:bg-pk-pale"
            >
              Open in my QR Pass
            </Link>
          </div>
        ) : (
          <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-5 shadow-xs">
            {/* Spot QR shows ONLY "Park now" */}
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-pk-pale px-3 py-1 text-[11px] font-bold text-pk-green-dark">
                Spot QR · Park now
              </span>
              <h1 className="text-2xl font-bold text-pk-ink">Spot {spot.bayNumber}</h1>
              <p className="flex items-center gap-1 text-xs text-pk-muted">
                <MapPin className="h-3.5 w-3.5 text-pk-green" />
                {place.name} · {place.address}
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-pk-ink pt-1">
                {spot.category === "two-wheeler" ? (
                  <Bike className="h-4 w-4 text-pk-green" />
                ) : (
                  <CarFront className="h-4 w-4 text-pk-green-dark" />
                )}
                {spot.category === "two-wheeler" ? "Bike spot" : "Car spot"} · {spot.floor} ·{" "}
                {spot.zone}
              </p>
            </div>

            {availability?.freeUntilIso && (
              <div className="rounded-2xl bg-slot-reserved-bg px-3.5 py-2.5 text-xs font-semibold text-slot-reserved">
                Free until{" "}
                {new Intl.DateTimeFormat("en-IN", {
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                }).format(new Date(availability.freeUntilIso))}
              </div>
            )}

            {availability && !availability.isAvailableForWindow && (
              <div className="rounded-2xl bg-slot-occupied-bg px-3.5 py-2.5 text-xs font-semibold text-slot-occupied">
                {availability.blockedReason ?? "This spot is busy right now."}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="spot-plate">Vehicle number</Label>
              <Input
                id="spot-plate"
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="e.g. KA 11 AB 1234"
                className="h-11 rounded-2xl font-mono uppercase"
              />
            </div>

            <div className="space-y-2">
              <Label>How long will you park?</Label>
              <div className="flex items-center justify-between rounded-2xl border border-pk-line bg-pk-canvas/60 p-2">
                <button
                  type="button"
                  aria-label="Less time"
                  onClick={() => setDurationHours((h) => Math.max(1, h - 1))}
                  className="grid h-10 w-10 place-items-center rounded-xl bg-white border border-pk-line text-pk-green-dark cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="text-base font-bold text-pk-ink">
                  {durationHours} {durationHours === 1 ? "hour" : "hours"}
                </span>
                <button
                  type="button"
                  aria-label="More time"
                  onClick={() => setDurationHours((h) => Math.min(24, h + 1))}
                  className="grid h-10 w-10 place-items-center rounded-xl bg-white border border-pk-line text-pk-green-dark cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-pk-canvas p-4">
              <div>
                <p className="text-xs text-pk-muted">
                  Price for {durationHours} {durationHours === 1 ? "hour" : "hours"}
                </p>
                <p className="text-[11px] text-pk-muted">
                  No pre-booking fee for Park now
                </p>
              </div>
              <p className="text-2xl font-bold text-pk-green-dark">{formatCurrency(price)}</p>
            </div>

            <button
              type="button"
              disabled={creatingOrder || Boolean(availability && !availability.isAvailableForWindow)}
              onClick={() => void handleParkNow()}
              className="pk-btn-gradient flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {creatingOrder ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              Park now · Pay {formatCurrency(price)}
            </button>
          </div>
        )}
      </main>

      <BookingCheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        order={order}
        summaryTitle={`Park now · Spot ${spot?.bayNumber ?? ""} · ${durationHours}h`}
        parkingCharge={pendingBooking?.parkingCharge ?? price}
        preBookingFee={0}
        onSuccess={({ booking, pass }) => {
          if (pass) {
            setIssuedPass({ booking, pass });
            toast.success("Pass QR ready!");
          }
        }}
        onFailed={(msg) => toast.error(msg)}
      />
    </div>
  );
}
