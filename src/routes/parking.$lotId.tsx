import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  CarFront,
  Layers3,
  Map as MapIcon,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Radar,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { BookingCheckoutModal } from "@/components/parkkaro/booking-checkout-modal";
import {
  type AppUiState,
  DemoPill,
  FloorSlotGrid,
  SlotLegend,
  StateFeedbackCard,
} from "@/components/parkkaro/parkkaro-shared";
import { SeekerHeader, SeekerMobileNav } from "@/components/parkkaro/seeker-header";
import { Input } from "@/components/ui/input";
import {
  countSlots,
  DEMO_LOTS,
  type DemoLot,
  type DemoSlot,
  type FloorCode,
  formatTariffSummary,
  type SeekerBookingRecord,
} from "@/lib/parkkaro-data";
import {
  calculateParkingCharge,
  formatCurrency,
  type VehicleCategory,
} from "@/lib/parking-domain";
import { formatDistanceLabel } from "@/lib/real-parking-search";
import {
  findSeekerLotById,
  loadActiveVehicle,
  loadSeekerBookings,
  loadSeekerLots,
  markActiveBookingStartedNow,
  saveActiveVehicle,
  saveSeekerBookings,
  saveSeekerLots,
} from "@/lib/seeker-store";
import {
  createBookingOrderServer,
  getPlaceAvailabilityServer,
} from "@/lib/parkkaro-api";
import type {
  BookingMode,
  RazorpayOrderView,
  ServerBooking,
  ServerPlace,
  SpotAvailabilityView,
} from "@/lib/parkkaro-types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/parking/$lotId")({
  head: () => ({
    meta: [
      { title: "Pick a parking spot — ParkKaro" },
      { name: "description", content: "View photos, parking charges, pick a spot, and book your QR pass." },
    ],
  }),
  component: ParkingLotDetailsPage,
});

function ParkingLotDetailsPage() {
  const { lotId } = Route.useParams();
  const navigate = useNavigate();

  const [lot, setLot] = useState<DemoLot | null>(() => findSeekerLotById(lotId));
  const [vehicle, setVehicle] = useState<VehicleCategory>("four-wheeler");
  const [plate, setPlate] = useState("KA 03 MQ 4821");
  const [modelName, setModelName] = useState("");
  const [activeFloor, setActiveFloor] = useState<FloorCode>(() => lot?.floors[0] ?? "B1");
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [bookingMode, setBookingMode] = useState<BookingMode>("now");
  const [arrivalDateTime, setArrivalDateTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [durationHours, setDurationHours] = useState(3);
  const [uiState, setUiState] = useState<AppUiState>("normal");

  // Server-backed availability, Razorpay test mode order & checkout modal
  const [serverPlace, setServerPlace] = useState<ServerPlace | null>(null);
  const [serverSpots, setServerSpots] = useState<SpotAvailabilityView[]>([]);
  const [checkoutOrder, setCheckoutOrder] = useState<RazorpayOrderView | null>(null);
  const [pendingServerBooking, setPendingServerBooking] = useState<ServerBooking | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Re-sync from server and sessionStorage on client mount
  useEffect(() => {
    const resolved = findSeekerLotById(lotId);
    setLot(resolved);
    setActivePhotoIdx(0);
    setSelectedSlotId(null);
    if (resolved) {
      setActiveFloor(resolved.floors[0] ?? "B1");
      setUiState(resolved.isFullDemo ? "parking-full" : "normal");
    }

    const storedVehicle = loadActiveVehicle();
    setVehicle(storedVehicle.category);
    setPlate(storedVehicle.plate);
    setModelName(storedVehicle.model);
  }, [lotId]);

  useEffect(() => {
    let active = true;
    const loadServerAvailability = async () => {
      try {
        const arrivalIso =
          bookingMode === "later" ? new Date(arrivalDateTime).toISOString() : new Date().toISOString();
        const res = await getPlaceAvailabilityServer({
          data: { lotId, arrivalTimeIso: arrivalIso, durationHours },
        });
        if (!active) return;
        if (res) {
          setServerPlace(res.place);
          setServerSpots(res.spots);
          // Populate lot card directly from server if user opened a server-only Mandya place
          setLot((prev) =>
            prev && prev.id === res.place.id
              ? prev
              : {
                  id: res.place.id,
                  name: res.place.name,
                  area: res.place.area,
                  city: res.place.city,
                  address: res.place.address,
                  distanceKm: 0.2,
                  driveMins: 2,
                  walkMins: 3,
                  hours: res.place.hours,
                  is24x7: res.place.is24x7,
                  photos: res.place.photos,
                  amenities: [
                    ...(res.place.amenities.covered ? ["Covered"] : []),
                    ...(res.place.amenities.hasGuard ? ["Security guard"] : []),
                    ...(res.place.amenities.hasCctv ? ["CCTV"] : []),
                  ],
                  directions: res.place.directions,
                  gracePeriodMins: res.place.gracePeriodMins,
                  noShowRule: "We refund your parking charge and keep the pre-booking fee.",
                  overstayRule: "Extra time must be paid before exit.",
                  mapX: 50,
                  mapY: 50,
                  lat: res.place.lat,
                  lng: res.place.lng,
                  tariffs: res.place.tariffs,
                  twoWheelerPercent: 45,
                  floors: res.place.floors,
                  gateName: res.place.gateName,
                  verificationStatus: "Verified",
                  ownerName: res.place.ownerName,
                  slots: res.place.spots.map((s) => ({
                    id: s.id,
                    bayNumber: s.bayNumber,
                    floor: s.floor,
                    zone: s.zone,
                    category: s.category,
                    status: s.status,
                    sensorId: `SNS-${s.bayNumber}`,
                  })),
                },
          );
        } else {
          setServerPlace(null);
          setServerSpots([]);
        }
      } catch {
        // leave existing client state
      }
    };
    void loadServerAvailability();
    return () => {
      active = false;
    };
  }, [lotId, bookingMode, arrivalDateTime, durationHours]);

  const effectiveFloor = lot
    ? lot.floors.includes(activeFloor)
      ? activeFloor
      : lot.floors[0]!
    : activeFloor;

  const floorSlots = useMemo(
    () => (lot ? lot.slots.filter((s) => s.floor === effectiveFloor) : []),
    [lot, effectiveFloor],
  );

  const lotVehicleCounts = useMemo(
    () =>
      lot
        ? countSlots(lot.slots, vehicle)
        : { total: 0, available: 0, occupied: 0, reserved: 0, blocked: 0 },
    [lot, vehicle],
  );

  const availableOnFloor = floorSlots.filter(
    (s) => s.status === "available" && s.category === vehicle,
  );
  const selectedSlot: DemoSlot | null =
    floorSlots.find(
      (s) => s.id === selectedSlotId && s.status === "available" && s.category === vehicle,
    ) ??
    availableOnFloor[0] ??
    null;

  const preBookingFee =
    bookingMode === "later" ? (serverPlace?.preBookingFee ?? 20) : 0;
  const parkingChargeTotal = lot
    ? calculateParkingCharge(durationHours, lot.tariffs[vehicle])
    : 0;
  const estimatedTotal = parkingChargeTotal + preBookingFee;

  const selectedServerAvailability = selectedSlot
    ? serverSpots.find((s) => s.bayNumber === selectedSlot.bayNumber) ?? null
    : null;

  const handleVehicleChange = (nextVehicle: VehicleCategory) => {
    setVehicle(nextVehicle);
    setSelectedSlotId(null);
    saveActiveVehicle({ category: nextVehicle, plate, model: modelName });
  };

  const handleConfirmBooking = async () => {
    if (!lot) return;
    if (uiState === "offline") {
      toast.error("You're offline — new bookings pause until reconnected. Saved QR pass still works.");
      return;
    }
    if (!selectedSlot || lotVehicleCounts.available === 0) {
      setUiState("parking-full");
      return;
    }

    // If this is a server-backed ParkKaro place, go through server validation + Razorpay test checkout
    if (serverPlace) {
      setCreatingOrder(true);
      try {
        const res = await createBookingOrderServer({
          data: {
            lotId: serverPlace.id,
            bayNumber: selectedSlot.bayNumber,
            category: vehicle,
            plate: plate || "KA 03 MQ 4821",
            mode: bookingMode,
            arrivalTimeIso:
              bookingMode === "later" ? new Date(arrivalDateTime).toISOString() : undefined,
            durationHours,
          },
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setPendingServerBooking(res.booking);
        setCheckoutOrder(res.order);
        setCheckoutOpen(true);
      } catch {
        toast.error("Could not start payment. Please try again.");
      } finally {
        setCreatingOrder(false);
      }
      return;
    }

    // Client fallback for non-server OpenStreetMap mapped places
    const existingBookings = loadSeekerBookings();
    const formattedArrival = new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(arrivalDateTime));

    const newBooking: SeekerBookingRecord = {
      id: `PK-${4083 + existingBookings.length}`,
      lotId: lot.id,
      lotName: lot.name,
      address: lot.address,
      bayNumber: selectedSlot.bayNumber,
      floor: selectedSlot.floor,
      zone: selectedSlot.zone,
      category: vehicle,
      plate,
      arrivalTime: bookingMode === "later" ? `Later, ${formattedArrival}` : `Now, ${formattedArrival}`,
      durationHours,
      baseAmount: lot.tariffs[vehicle].baseAmount,
      totalAmount: estimatedTotal,
      status: "active",
      directions: lot.directions.join(" → "),
      graceMins: lot.gracePeriodMins,
      createdAt: "Just now",
      offlineSaved: true,
    };

    const updatedLots = loadSeekerLots().map((item) =>
      item.id !== lot.id
        ? item
        : {
            ...item,
            slots: item.slots.map((s) =>
              s.id === selectedSlot.id ? { ...s, status: "reserved" as const } : s,
            ),
          },
    );
    saveSeekerLots(updatedLots);
    saveSeekerBookings([
      newBooking,
      ...existingBookings.map((b) =>
        b.status === "active" ? { ...b, status: "completed" as const } : b,
      ),
    ]);
    markActiveBookingStartedNow();
    toast.success(`Parking spot ${newBooking.bayNumber} booked! Your QR pass is saved.`);
    void navigate({ to: "/seeker", search: { tab: "pass" } });
  };

  return (
    <div className="min-h-screen bg-pk-canvas pb-24 text-pk-ink md:pb-10">
      {/* Shared Seeker Header */}
      <SeekerHeader
        active="explore"
        vehicle={vehicle}
        plate={plate}
        onChangeVehicle={handleVehicleChange}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Back button */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/seeker"
            search={{ tab: "explore" }}
            className="inline-flex items-center gap-2 rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-ink shadow-xs transition hover:border-pk-green/50 hover:bg-pk-pale/40"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-pk-green-dark" />
            Back to nearby parking
          </Link>

          <div className="inline-flex rounded-full border border-pk-line bg-white p-1">
            <button
              type="button"
              onClick={() => handleVehicleChange("two-wheeler")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                vehicle === "two-wheeler"
                  ? "bg-pk-green-dark text-white"
                  : "text-pk-muted hover:text-pk-ink",
              )}
            >
              <Bike className="h-3.5 w-3.5" /> Bike
            </button>
            <button
              type="button"
              onClick={() => handleVehicleChange("four-wheeler")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                vehicle === "four-wheeler"
                  ? "bg-pk-green-dark text-white"
                  : "text-pk-muted hover:text-pk-ink",
              )}
            >
              <CarFront className="h-3.5 w-3.5" /> Car
            </button>
          </div>
        </div>

        {!lot ? (
          <div className="rounded-3xl border border-pk-line bg-card p-8 text-center">
            <h1 className="text-lg font-bold text-pk-ink">Parking place not found</h1>
            <p className="mt-1.5 text-sm text-pk-muted">
              Go back to nearby parking and pick a place from the map or list.
            </p>
            <button
              type="button"
              onClick={() => void navigate({ to: "/seeker", search: { tab: "explore" } })}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-pk-green-dark px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              Back to nearby parking
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {uiState !== "normal" && (
              <StateFeedbackCard
                state={uiState}
                onAction={() => {
                  if (uiState === "parking-full") {
                    void navigate({ to: "/parking/$lotId", params: { lotId: DEMO_LOTS[0]!.id } });
                  } else {
                    setUiState("normal");
                  }
                }}
              />
            )}

            <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
              <div className="space-y-5">
                {/* Details card: photos, hours, charges */}
                <div className="overflow-hidden rounded-3xl border border-pk-line bg-card p-4 sm:p-6">
                  <div className="grid gap-5 sm:grid-cols-[220px_1fr]">
                    <div className="space-y-2">
                      <img
                        src={lot.photos[activePhotoIdx] ?? lot.photos[0]}
                        alt={lot.name}
                        className="h-40 w-full rounded-2xl object-cover"
                      />
                      {lot.photos.length > 1 && (
                        <div className="flex gap-2">
                          {lot.photos.map((photo, idx) => (
                            <button
                              key={photo}
                              type="button"
                              onClick={() => setActivePhotoIdx(idx)}
                              className={cn(
                                "h-10 flex-1 overflow-hidden rounded-lg border transition cursor-pointer",
                                activePhotoIdx === idx
                                  ? "border-pk-green-dark ring-2 ring-pk-green/25"
                                  : "border-pk-line opacity-70 hover:opacity-100",
                              )}
                            >
                              <img src={photo} alt="" className="h-full w-full object-cover" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <DemoPill
                            label={
                              lot.source === "osm"
                                ? "Mapped parking (OSM)"
                                : lot.source === "osm-potential"
                                  ? lot.osmParkingType ?? "Potential facility (OSM)"
                                  : lot.verificationStatus
                            }
                          />
                          <span className="text-[11px] font-medium text-pk-muted">
                            {lot.hours}
                          </span>
                        </div>
                        <h1 className="mt-2 text-2xl font-bold tracking-tight text-pk-ink">
                          {lot.name}
                        </h1>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-pk-muted">
                          <MapPin className="h-3.5 w-3.5 text-pk-green" />
                          {lot.address} ({formatDistanceLabel(lot.distanceM, lot.distanceKm)})
                        </p>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {lot.amenities.map((item) => (
                            <span
                              key={item}
                              className="rounded-full border border-pk-line bg-pk-canvas px-2.5 py-1 text-[11px] font-medium text-pk-ink"
                            >
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Parking charges summary */}
                      <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-xl border border-pk-line bg-pk-canvas/65 p-3">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-pk-muted">
                            <Bike className="h-3.5 w-3.5 text-pk-green" /> Bike parking charges (₹)
                          </p>
                          <p className="mt-1 text-xs font-bold text-pk-ink">
                            {formatTariffSummary(lot.tariffs["two-wheeler"])}
                          </p>
                        </div>
                        <div className="rounded-xl border border-pk-line bg-pk-canvas/65 p-3">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-pk-muted">
                            <CarFront className="h-3.5 w-3.5 text-pk-green-dark" /> Car parking charges (₹)
                          </p>
                          <p className="mt-1 text-xs font-bold text-pk-ink">
                            {formatTariffSummary(lot.tariffs["four-wheeler"])}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pick a parking spot */}
                <div className="rounded-3xl border border-pk-line bg-card p-4 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-bold text-pk-ink">
                        <Layers3 className="h-4 w-4 text-pk-green" />
                        Pick a parking spot
                      </h2>
                      <p className="text-xs text-pk-muted">
                        Tap any green {vehicle === "two-wheeler" ? "bike" : "car"} spot.
                      </p>
                    </div>

                    <div className="flex gap-1.5">
                      {lot.floors.map((floor) => (
                        <button
                          key={floor}
                          type="button"
                          onClick={() => {
                            setActiveFloor(floor);
                            setSelectedSlotId(null);
                          }}
                          className={cn(
                            "rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                            effectiveFloor === floor
                              ? "bg-pk-green-dark text-white"
                              : "border border-pk-line bg-pk-canvas text-pk-muted hover:text-pk-ink",
                          )}
                        >
                          {floor}
                        </button>
                      ))}
                    </div>
                  </div>

                  <FloorSlotGrid
                    slots={floorSlots}
                    vehicleFilter={vehicle}
                    selectedSlotId={selectedSlot?.id}
                    onSelectSlot={(slot) => {
                      setSelectedSlotId(slot.id);
                      if (uiState === "slot-taken") setUiState("normal");
                    }}
                  />

                  <div className="mt-5 border-t border-pk-line pt-4">
                    <SlotLegend />
                  </div>
                </div>
              </div>

              {/* Book now panel */}
              <div className="h-fit rounded-3xl border border-pk-line bg-card p-5 shadow-xs lg:sticky lg:top-20">
                <div className="flex items-center justify-between border-b border-pk-line pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-pk-green">
                      {bookingMode === "now" ? "Park now" : "Book for later"}
                    </p>
                    <h2 className="text-lg font-bold text-pk-ink">Book your parking spot</h2>
                  </div>
                  <DemoPill label={serverPlace ? "Razorpay Test" : "Instant pass"} />
                </div>

                {/* Park now / Book for later toggle */}
                <div className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border border-pk-line bg-pk-canvas p-1">
                  <button
                    type="button"
                    onClick={() => setBookingMode("now")}
                    className={cn(
                      "rounded-xl py-2 text-xs font-semibold transition cursor-pointer",
                      bookingMode === "now"
                        ? "bg-pk-green-dark text-white"
                        : "text-pk-muted hover:text-pk-ink",
                    )}
                  >
                    Park now
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingMode("later")}
                    className={cn(
                      "rounded-xl py-2 text-xs font-semibold transition cursor-pointer",
                      bookingMode === "later"
                        ? "bg-pk-green-dark text-white"
                        : "text-pk-muted hover:text-pk-ink",
                    )}
                  >
                    Book for later
                  </button>
                </div>

                <div className="mt-4 space-y-4">
                  <div className="rounded-2xl border border-pk-line bg-pk-canvas/70 p-3.5">
                    <p className="text-[11px] text-pk-muted">Selected spot</p>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-sm font-bold text-pk-ink">
                        {selectedSlot ? selectedSlot.bayNumber : "No spot free"}
                      </span>
                      <span className="text-xs font-medium text-pk-green-dark">
                        {selectedSlot ? selectedSlot.zone : "Lot full"}
                      </span>
                    </div>
                    {selectedServerAvailability?.freeUntilIso && (
                      <p className="mt-1.5 text-[11px] font-semibold text-slot-reserved">
                        Free until{" "}
                        {new Intl.DateTimeFormat("en-IN", {
                          hour: "numeric",
                          minute: "2-digit",
                          hour12: true,
                        }).format(new Date(selectedServerAvailability.freeUntilIso))}
                      </p>
                    )}
                    {selectedServerAvailability && !selectedServerAvailability.isAvailableForWindow && (
                      <p className="mt-1.5 text-[11px] font-semibold text-slot-occupied">
                        {selectedServerAvailability.blockedReason}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3">
                    {bookingMode === "later" && (
                      <div>
                        <label
                          htmlFor="lot-arrival-time"
                          className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-pk-muted"
                        >
                          Arrival (up to 2 hours from now)
                        </label>
                        <Input
                          id="lot-arrival-time"
                          type="datetime-local"
                          value={arrivalDateTime}
                          onChange={(e) => setArrivalDateTime(e.target.value)}
                          className="h-10 rounded-xl text-xs font-semibold"
                        />
                      </div>
                    )}
                    <div>
                      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-pk-muted">
                        Duration
                      </span>
                      <div className="flex h-10 items-center justify-between rounded-xl border border-pk-line bg-white px-1.5">
                        <button
                          type="button"
                          aria-label="Decrease hours"
                          disabled={durationHours <= 1}
                          onClick={() => setDurationHours((h) => Math.max(1, h - 1))}
                          className="grid h-7 w-7 place-items-center rounded-lg bg-pk-pale text-pk-green-dark disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="text-xs font-bold">{durationHours}h</span>
                        <button
                          type="button"
                          aria-label="Increase hours"
                          disabled={durationHours >= 24}
                          onClick={() => setDurationHours((h) => Math.min(24, h + 1))}
                          className="grid h-7 w-7 place-items-center rounded-lg bg-pk-pale text-pk-green-dark disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Price breakdown */}
                  <div className="rounded-2xl border border-pk-line bg-pk-pale/35 p-3.5">
                    <div className="flex items-center justify-between text-xs text-pk-muted">
                      <span>Parking charge ({durationHours}h)</span>
                      <span>{formatCurrency(parkingChargeTotal)}</span>
                    </div>
                    {preBookingFee > 0 && (
                      <div className="mt-1 flex items-center justify-between text-xs text-pk-muted">
                        <span>Pre-booking fee</span>
                        <span>{formatCurrency(preBookingFee)}</span>
                      </div>
                    )}
                    <div className="mt-1 flex items-center justify-between text-xs text-pk-muted">
                      <span>Most you pay in a day</span>
                      <span>{formatCurrency(lot.tariffs[vehicle].dailyMaximum)}</span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between border-t border-pk-line pt-2.5">
                      <span className="text-xs font-bold text-pk-ink">Total price</span>
                      <span className="text-xl font-bold text-pk-green-dark">
                        {formatCurrency(estimatedTotal)}
                      </span>
                    </div>
                  </div>

                  {/* Simple rules */}
                  <div className="space-y-2 rounded-2xl border border-pk-line bg-white p-3.5 text-[11px] leading-relaxed text-pk-muted">
                    <p className="flex items-center gap-1.5 font-semibold text-pk-ink">
                      <ShieldCheck className="h-3.5 w-3.5 text-pk-green" /> Simple rules
                    </p>
                    <p>
                      <strong className="text-pk-ink">10-minute gap:</strong> Kept between every two bookings.
                    </p>
                    <p>
                      <strong className="text-pk-ink">Cancel or didn&apos;t come:</strong> We refund the parking charge and keep the pre-booking fee.
                    </p>
                    <p>
                      <strong className="text-pk-ink">Extra time:</strong> Paid before exit.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleConfirmBooking()}
                    disabled={!selectedSlot || uiState === "offline" || creatingOrder}
                    className="pk-btn-gradient flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0 cursor-pointer"
                  >
                    {creatingOrder ? "Starting payment…" : `Pay ${formatCurrency(estimatedTotal)} & get pass`}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Shared Mobile Bottom Nav */}
      <SeekerMobileNav active="explore" />

      <BookingCheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        order={checkoutOrder}
        summaryTitle={`${lot?.name ?? "ParkKaro"} · Spot ${selectedSlot?.bayNumber ?? ""} · ${durationHours}h`}
        parkingCharge={pendingServerBooking?.parkingCharge ?? parkingChargeTotal}
        preBookingFee={pendingServerBooking?.preBookingFee ?? preBookingFee}
        onSuccess={({ booking, pass }) => {
          toast.success(
            pass
              ? `Payment confirmed! Backup code: ${pass.backupCode}`
              : `Spot ${booking.bayNumber} confirmed!`,
          );
          void navigate({ to: "/seeker", search: { tab: "pass" } });
        }}
        onFailed={(msg) => toast.error(msg)}
      />
    </div>
  );
}
