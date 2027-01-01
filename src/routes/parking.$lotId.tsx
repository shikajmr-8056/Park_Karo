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
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import {
  type AppUiState,
  DemoPill,
  FloorSlotGrid,
  ParkKaroLogo,
  SlotLegend,
  StateFeedbackCard,
} from "@/components/parkkaro/parkkaro-shared";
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
  const [arrivalTime, setArrivalTime] = useState("10:30");
  const [durationHours, setDurationHours] = useState(3);
  const [uiState, setUiState] = useState<AppUiState>("normal");

  // Re-sync from sessionStorage on client mount (handles real OpenStreetMap search results)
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

  const estimatedTotal = lot
    ? calculateParkingCharge(durationHours, lot.tariffs[vehicle])
    : 0;

  const handleVehicleChange = (nextVehicle: VehicleCategory) => {
    setVehicle(nextVehicle);
    setSelectedSlotId(null);
    saveActiveVehicle({ category: nextVehicle, plate, model: modelName });
  };

  const handleConfirmBooking = () => {
    if (!lot) return;
    if (uiState === "offline") {
      toast.error("You're offline — new bookings pause until reconnected. Saved QR pass still works.");
      return;
    }
    if (!selectedSlot || lotVehicleCounts.available === 0) {
      setUiState("parking-full");
      return;
    }

    const existingBookings = loadSeekerBookings();
    const formattedArrival = new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(`2027-01-01T${arrivalTime}:00`));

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
      arrivalTime: `Today, ${formattedArrival}`,
      durationHours,
      baseAmount: lot.tariffs[vehicle].baseAmount,
      totalAmount: estimatedTotal,
      status: "active",
      directions: lot.directions.join(" → "),
      graceMins: lot.gracePeriodMins,
      createdAt: "Just now",
      offlineSaved: true,
    };

    // Mark spot as booked in shared session state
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
    <div className="min-h-screen bg-pk-canvas pb-20 text-pk-ink md:pb-10">
      {/* Top header matching Seeker page */}
      <header className="sticky top-0 z-40 border-b border-pk-line bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/">
              <ParkKaroLogo size="sm" />
            </Link>
            <DemoPill label="Seeker" className="hidden sm:inline-flex" />
          </div>

          <nav className="hidden items-center gap-1 rounded-full border border-pk-line bg-pk-canvas p-1 md:flex">
            <Link
              to="/seeker"
              search={{ tab: "explore" }}
              className="inline-flex items-center gap-1.5 rounded-full bg-pk-green-dark px-4 py-1.5 text-xs font-semibold text-white transition"
            >
              <MapIcon className="h-3.5 w-3.5" />
              Find parking
            </Link>
            <Link
              to="/seeker"
              search={{ tab: "pass" }}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-pk-muted transition hover:text-pk-ink"
            >
              <QrCode className="h-3.5 w-3.5" />
              Active pass
            </Link>
            <Link
              to="/seeker"
              search={{ tab: "history" }}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-pk-muted transition hover:text-pk-ink"
            >
              <Receipt className="h-3.5 w-3.5" />
              History &amp; receipts
            </Link>
          </nav>

          <Link
            to="/seeker"
            search={{ tab: "explore" }}
            className="inline-flex items-center gap-2 rounded-full border border-pk-line bg-pk-pale/55 px-3 py-1.5 text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale"
          >
            {vehicle === "two-wheeler" ? (
              <Bike className="h-3.5 w-3.5" />
            ) : (
              <CarFront className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{plate}</span>
            <span className="sm:hidden">{vehicle === "two-wheeler" ? "Bike" : "Car"}</span>
          </Link>
        </div>
      </header>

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
                      Book now
                    </p>
                    <h2 className="text-lg font-bold text-pk-ink">Book your parking spot</h2>
                  </div>
                  <DemoPill label="Instant pass" />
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
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="lot-arrival-time"
                        className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-pk-muted"
                      >
                        Arrival
                      </label>
                      <Input
                        id="lot-arrival-time"
                        type="time"
                        value={arrivalTime}
                        onChange={(e) => setArrivalTime(e.target.value)}
                        className="h-10 rounded-xl text-xs font-semibold"
                      />
                    </div>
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
                      <span>
                        Price for first {lot.tariffs[vehicle].baseHours}{" "}
                        {lot.tariffs[vehicle].baseHours === 1 ? "hour" : "hours"}
                      </span>
                      <span>{formatCurrency(lot.tariffs[vehicle].baseAmount)}</span>
                    </div>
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
                      <strong className="text-pk-ink">Free wait time:</strong> {lot.gracePeriodMins} mins after arrival time.
                    </p>
                    <p>
                      <strong className="text-pk-ink">Booked but didn&apos;t come:</strong> {lot.noShowRule}
                    </p>
                    <p>
                      <strong className="text-pk-ink">Extra time:</strong> {lot.overstayRule}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmBooking}
                    disabled={!selectedSlot || uiState === "offline"}
                    className="pk-btn-gradient flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0 cursor-pointer"
                  >
                    Confirm &amp; get QR pass
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-pk-line bg-white/95 py-2 backdrop-blur-md md:hidden">
        <Link
          to="/seeker"
          search={{ tab: "explore" }}
          className="flex flex-col items-center gap-1 text-[10px] font-semibold text-pk-green-dark"
        >
          <MapIcon className="h-5 w-5" />
          Explore
        </Link>
        <Link
          to="/seeker"
          search={{ tab: "pass" }}
          className="flex flex-col items-center gap-1 text-[10px] font-semibold text-pk-muted"
        >
          <QrCode className="h-5 w-5" />
          QR Pass
        </Link>
        <Link
          to="/seeker"
          search={{ tab: "history" }}
          className="flex flex-col items-center gap-1 text-[10px] font-semibold text-pk-muted"
        >
          <Receipt className="h-5 w-5" />
          Receipts
        </Link>
      </nav>
    </div>
  );
}
