import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bike,
  CarFront,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Crosshair,
  Download,
  IndianRupee,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  QrCode,
  Radar,
  Receipt,
  Search,
  Timer,
  Trash2,
  User,
  WifiOff,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import { BookingCheckoutModal } from "@/components/parkkaro/booking-checkout-modal";
import { ParkKaroMap, type MapCenterLocation } from "@/components/parkkaro/parkkaro-map";
import { PassCard } from "@/components/parkkaro/pass-card";
import { SeekerHeader, SeekerMobileNav } from "@/components/parkkaro/seeker-header";
import {
  cancelOrNoShowBookingServer,
  createExtraTimeOrderServer,
  getBookingsAndReceiptsServer,
  listPlacesServer,
  reportSpotTakenServer,
} from "@/lib/parkkaro-api";
import type {
  RazorpayOrderView,
  ReceiptBundle,
  ServerPayment,
  ServerPlace,
} from "@/lib/parkkaro-types";
import {
  type AppUiState,
  DemoPill,
  ParkKaroLogo,
  StateFeedbackCard,
} from "@/components/parkkaro/parkkaro-shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  countSlots,
  DEMO_LOTS,
  type DemoLot,
  INITIAL_SEEKER_BOOKINGS,
  type SeekerBookingRecord,
} from "@/lib/parkkaro-data";
import {
  extendParkingSession,
  formatCurrency,
  type VehicleCategory,
} from "@/lib/parking-domain";
import {
  fetchNearbyRealParking,
  formatDistanceLabel,
  geocodeLocation,
  type GeoPlace,
  reverseGeocode,
} from "@/lib/real-parking-search";
import {
  loadActiveElapsedSeconds,
  loadActiveVehicle,
  loadSavedVehicles,
  loadSeekerBookings,
  loadSeekerLots,
  loadSeekerProfile,
  loadSeekerSearch,
  saveActiveVehicle,
  saveSavedVehicles,
  saveSeekerBookings,
  saveSeekerLots,
  saveSeekerProfile,
  saveSeekerSearch,
  type SeekerProfile,
} from "@/lib/seeker-store";
import { cn } from "@/lib/utils";

type SeekerTab = "explore" | "pass" | "history" | "profile";

export const Route = createFileRoute("/seeker")({
  validateSearch: (search: Record<string, unknown>): { tab?: SeekerTab } => ({
    tab:
      search["tab"] === "pass" ||
      search["tab"] === "history" ||
      search["tab"] === "profile" ||
      search["tab"] === "explore"
        ? search["tab"]
        : "explore",
  }),
  head: () => ({
    meta: [
      { title: "Seeker App — ParkKaro" },
      { name: "description", content: "Find parking spots nearby, pick a floor, and get your QR pass." },
    ],
  }),
  component: SeekerPage,
});

function formatTimer(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function SeekerPage() {
  const { tab: searchTab } = Route.useSearch();
  const navigate = useNavigate();

  const tab: SeekerTab = searchTab ?? "explore";
  const goToTab = (nextTab: SeekerTab) => {
    void navigate({ to: "/seeker", search: { tab: nextTab } });
  };
  const [uiState, setUiState] = useState<AppUiState>("normal");
  const [query, setQuery] = useState("");
  const [vehicle, setVehicle] = useState<VehicleCategory>("four-wheeler");
  const [plate, setPlate] = useState("KA 03 MQ 4821");
  const [modelName, setModelName] = useState("");
  const [savedVehicles, setSavedVehicles] = useState<
    { category: VehicleCategory; plate: string; model: string }[]
  >([]);
  const [lots, setLots] = useState<DemoLot[]>([]);
  const [bookings, setBookings] = useState<SeekerBookingRecord[]>(INITIAL_SEEKER_BOOKINGS);
  const [receiptBooking, setReceiptBooking] = useState<SeekerBookingRecord | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(4938);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [profile, setProfile] = useState<SeekerProfile>({
    name: "Driver",
    phone: "+91 98765 43210",
    email: "",
  });
  const [newVehType, setNewVehType] = useState<VehicleCategory>("two-wheeler");
  const [newVehPlate, setNewVehPlate] = useState("");
  const [newVehModel, setNewVehModel] = useState("");

  useEffect(() => {
    setProfile(loadSeekerProfile());
  }, []);

  // Real location & 500m radius OpenStreetMap parking lookup state
  const [centerLocation, setCenterLocation] = useState<MapCenterLocation | null>(null);
  const [searchRadiusM, setSearchRadiusM] = useState<number>(500);
  const [isLocating, setIsLocating] = useState(false);
  const [isSearchingArea, setIsSearchingArea] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<GeoPlace[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [realModeActive, setRealModeActive] = useState(false);

  // Server-backed passes, receipts & payment history
  const [serverReceipts, setServerReceipts] = useState<ReceiptBundle[]>([]);
  const [serverPayments, setServerPayments] = useState<ServerPayment[]>([]);
  const [serverPlaces, setServerPlaces] = useState<ServerPlace[]>([]);
  const [extraOrder, setExtraOrder] = useState<RazorpayOrderView | null>(null);
  const [extraModalOpen, setExtraModalOpen] = useState(false);

  const refreshServerData = async () => {
    try {
      const [bundle, placeList] = await Promise.all([
        getBookingsAndReceiptsServer(),
        listPlacesServer(),
      ]);
      setServerReceipts(bundle.receipts);
      setServerPayments(bundle.payments);
      setServerPlaces(placeList);
    } catch {
      // keep existing offline display
    }
  };

  useEffect(() => {
    void refreshServerData();
  }, [tab]);

  const loadRealParkingAt = async (
    lat: number,
    lng: number,
    label: string,
    radius = 500,
  ) => {
    setCenterLocation({ lat, lng, label });
    setSearchRadiusM(radius);
    setIsSearchingArea(true);
    setLocationNotice(null);
    setRealModeActive(true);
    setUiState("loading");

    try {
      const result = await fetchNearbyRealParking(lat, lng, radius, label);
      setLots(result.lots);
      saveSeekerLots(result.lots);
      saveSeekerSearch({
        query: label,
        centerLocation: { lat, lng, label },
        searchRadiusM: result.radiusUsedM,
        realModeActive: true,
      });
      setSearchRadiusM(result.radiusUsedM);
      if (result.lots.length > 0) {
        setUiState("normal");
        const parts = [
          result.explicitCount > 0 ? `${result.explicitCount} mapped parking` : null,
          result.potentialCount > 0 ? `${result.potentialCount} potential ${result.potentialCount === 1 ? "facility" : "facilities"}` : null,
        ].filter(Boolean);
        const summary = `Found ${parts.join(" & ")} within ${result.radiusUsedM} m.`;
        toast.success(summary);
        if (result.expandedRadius) {
          setLocationNotice(
            `No parking facilities found inside 500 m of ${label}. Showing closest real spots within ${(result.radiusUsedM / 1000).toFixed(1)} km.`,
          );
        }
      } else {
        setUiState("empty");
        setLocationNotice(`No parking or commercial facilities found within ${result.radiusUsedM} m of ${label}.`);
      }
    } catch {
      setUiState("empty");
      setLocationNotice("Could not reach OpenStreetMap right now. Try again or pick a nearby lot.");
      toast.error("Real parking lookup failed — try again in a moment.");
    } finally {
      setIsSearchingArea(false);
    }
  };

  const MANDYA_DEFAULT = { lat: 12.5218, lng: 76.8951, label: "Mandya" };

  const requestCurrentLocation = (silentPrompt = false) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      if (silentPrompt) {
        setQuery(MANDYA_DEFAULT.label);
        void loadRealParkingAt(MANDYA_DEFAULT.lat, MANDYA_DEFAULT.lng, MANDYA_DEFAULT.label, 500);
      } else {
        setLocationNotice("Geolocation is not supported in this browser. Enter a location manually.");
      }
      return;
    }

    setIsLocating(true);
    setLocationNotice(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const readable = await reverseGeocode(lat, lng);
        setQuery(readable);
        setIsLocating(false);
        await loadRealParkingAt(lat, lng, readable, 500);
      },
      (err) => {
        setIsLocating(false);
        if (silentPrompt) {
          setQuery(MANDYA_DEFAULT.label);
          void loadRealParkingAt(MANDYA_DEFAULT.lat, MANDYA_DEFAULT.lng, MANDYA_DEFAULT.label, 500);
          return;
        }
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location access denied. Enter any location manually above to see parking within 500 m."
            : "Couldn't detect your current location. Enter a location manually above.";
        setLocationNotice(msg);
        toast.info(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleManualLocationSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      toast.error("Enter a street, landmark, or area name.");
      return;
    }
    setShowSuggestions(false);
    setIsSearchingArea(true);
    try {
      const matches = await geocodeLocation(q);
      if (matches.length === 0) {
        setLocationNotice(`Couldn't find "${q}" in India. Try adding the city name.`);
        setIsSearchingArea(false);
        return;
      }
      const best = matches[0]!;
      setQuery(best.shortName);
      await loadRealParkingAt(best.lat, best.lng, best.shortName, 500);
    } catch {
      setIsSearchingArea(false);
      setLocationNotice("Location search is temporarily unavailable. Please try again.");
    }
  };

  // Debounced autocomplete suggestions for manual location entry
  useEffect(() => {
    const q = query.trim();
    if (!showSuggestions || q.length < 3) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const results = await geocodeLocation(q);
        setSuggestions(results);
      } catch {
        setSuggestions([]);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, showSuggestions]);

  // Hydrate saved search, lots, bookings, and vehicle(s) on mount; only prompt GPS if no search is saved yet
  useEffect(() => {
    setLots(loadSeekerLots());
    setBookings(loadSeekerBookings());
    setElapsedSeconds(loadActiveElapsedSeconds(4938));

    const list = loadSavedVehicles();
    if (list.length > 0) {
      setSavedVehicles(list);
    }
    const activeVeh = loadActiveVehicle();
    setVehicle(activeVeh.category);
    setPlate(activeVeh.plate);
    setModelName(activeVeh.model);

    const savedSearch = loadSeekerSearch();
    if (savedSearch && savedSearch.realModeActive && savedSearch.centerLocation) {
      setQuery(savedSearch.query);
      setCenterLocation(savedSearch.centerLocation);
      setSearchRadiusM(savedSearch.searchRadiusM);
      setRealModeActive(true);
      return;
    }

    if (!searchTab || searchTab === "explore") {
      requestCurrentLocation(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tick active session timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const filteredLots = useMemo(() => {
    // When showing real OpenStreetMap results around a center, display all results sorted by exact meter distance
    if (realModeActive) {
      return [...lots].sort((a, b) => (a.distanceM ?? a.distanceKm * 1000) - (b.distanceM ?? b.distanceKm * 1000));
    }
    const q = query.trim().toLowerCase();
    return [...lots]
      .filter((lot) =>
        `${lot.name} ${lot.area} ${lot.address}`.toLowerCase().includes(q),
      )
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [lots, query, realModeActive]);

  const activeBooking = bookings.find((b) => b.status === "active") ?? bookings[0] ?? null;

  const handleSelectLot = (lotId: string) => {
    saveSeekerLots(lots);
    saveActiveVehicle({ category: vehicle, plate, model: modelName });
    saveSeekerSearch({
      query,
      centerLocation,
      searchRadiusM,
      realModeActive,
    });
    void navigate({ to: "/parking/$lotId", params: { lotId } });
  };

  const handleExtendActive = () => {
    if (!activeBooking) return;
    const lot = lots.find((l) => l.id === activeBooking.lotId) ?? lots[0] ?? DEMO_LOTS[0]!;
    const extended = extendParkingSession(activeBooking.durationHours, lot.tariffs[activeBooking.category]);
    const updatedBookings = bookings.map((b) =>
      b.id === activeBooking.id
        ? { ...b, durationHours: extended.durationHours, totalAmount: extended.amount }
        : b,
    );
    setBookings(updatedBookings);
    saveSeekerBookings(updatedBookings);
    toast.success(`Extended to ${extended.durationHours}h · New total ${formatCurrency(extended.amount)}`);
  };

  const handleReassignBay = () => {
    if (!activeBooking) return;
    const lot = lots.find((l) => l.id === activeBooking.lotId) ?? lots[0]!;
    const replacement = lot.slots.find(
      (s) => s.status === "available" && s.category === activeBooking.category && s.bayNumber !== activeBooking.bayNumber,
    );
    if (!replacement) {
      setUiState("parking-full");
      return;
    }
    const updatedBookings = bookings.map((b) =>
      b.id === activeBooking.id
        ? { ...b, bayNumber: replacement.bayNumber, floor: replacement.floor, zone: replacement.zone }
        : b,
    );
    setBookings(updatedBookings);
    saveSeekerBookings(updatedBookings);
    setUiState("normal");
    toast.success(`Moved you to free spot ${replacement.bayNumber} (${replacement.zone}).`);
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-pk-canvas pb-24 text-pk-ink md:pb-8">
      {/* Shared Seeker Header */}
      <SeekerHeader
        active={tab}
        vehicle={vehicle}
        plate={plate}
        onSelectSeekerTab={goToTab}
        onClickPlate={() => setVehicleModalOpen(true)}
        onChangeVehicle={(nextVehicle) => {
          setVehicle(nextVehicle);
          saveActiveVehicle({ category: nextVehicle, plate, model: modelName });
        }}
      />

      <main
        className={cn(
          "mx-auto w-full max-w-7xl min-w-0",
          tab === "explore" ? "px-0 pt-2.5 sm:px-6 sm:py-5" : "px-4 py-5 sm:px-6",
        )}
      >
        {/* Active state feedback banner */}
        {uiState !== "normal" && (
          <div className="mb-5">
            <StateFeedbackCard
              state={uiState}
              onAction={() => {
                if (uiState === "offline") {
                  goToTab("pass");
                } else if (uiState === "empty") {
                  setQuery("");
                  setUiState("normal");
                } else if (uiState === "parking-full") {
                  if (lots[0]) handleSelectLot(lots[0].id);
                  setUiState("normal");
                } else if (uiState === "slot-taken") {
                  setUiState("normal");
                  toast.success("Picked the next free parking spot.");
                } else if (uiState === "bay-occupied") {
                  handleReassignBay();
                } else {
                  setUiState("normal");
                }
              }}
              onSecondaryAction={
                uiState === "bay-occupied"
                  ? () => {
                      toast.info("Dispute ticket opened with lot owner & admin.");
                      setUiState("normal");
                    }
                  : undefined
              }
            />
          </div>
        )}

        {/* TAB 1: EXPLORE — Rapido-style full-bleed mobile map + compact search + sheet */}
        {tab === "explore" && (
          <div className="space-y-2.5 lg:space-y-5">
            {/* Compact single-row floating search bar with embedded GPS icon button */}
            <div className="space-y-2 px-3 sm:px-0">
              <form
                onSubmit={handleManualLocationSearch}
                className="flex items-center gap-2 rounded-2xl bg-white p-1.5 shadow-[0_6px_24px_-10px_rgba(21,70,59,0.22),0_0_0_1px_rgba(21,70,59,0.09)] transition focus-within:shadow-[0_8px_28px_-10px_rgba(21,70,59,0.28),0_0_0_1.5px_#1e594d]"
              >
                <div className="relative flex min-w-0 flex-1 items-center">
                  {isSearchingArea ? (
                    <Loader2 className="pointer-events-none absolute left-3 h-4 w-4 animate-spin text-pk-green" />
                  ) : (
                    <Search className="pointer-events-none absolute left-3 h-4 w-4 text-pk-green" />
                  )}
                  <Input
                    value={query}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setShowSuggestions(true);
                      if (uiState === "empty") setUiState("normal");
                    }}
                    placeholder="Search street or landmark..."
                    className="h-10 w-full rounded-xl border-0 bg-transparent pl-9 pr-2 text-[13.5px] font-medium text-pk-ink shadow-none placeholder:text-pk-muted/80 focus-visible:ring-0"
                  />

                  {showSuggestions && suggestions.length > 0 && (
                    <div className="absolute inset-x-0 top-12 z-[1200] overflow-hidden rounded-2xl border border-pk-line bg-white shadow-xl">
                      {suggestions.map((place) => (
                        <button
                          key={`${place.lat}-${place.lng}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setQuery(place.shortName);
                            setShowSuggestions(false);
                            void loadRealParkingAt(place.lat, place.lng, place.shortName, 500);
                          }}
                          className="flex w-full items-start gap-2.5 border-b border-pk-line/60 px-4 py-2.5 text-left text-xs transition hover:bg-pk-pale/50 last:border-b-0 cursor-pointer"
                        >
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pk-green" />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-pk-ink">{place.shortName}</span>
                            <span className="block truncate text-[11px] text-pk-muted">{place.label}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Use current location"
                  title="Use current location"
                  onClick={() => requestCurrentLocation(false)}
                  disabled={isLocating || isSearchingArea}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pk-pale/85 px-3 text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale active:scale-95 disabled:opacity-60 lg:px-4 cursor-pointer"
                >
                  <Crosshair className={cn("h-4 w-4", isLocating && "animate-spin")} />
                  <span className="hidden lg:inline">
                    {isLocating ? "Locating..." : "Use current location"}
                  </span>
                </button>
              </form>

              {locationNotice && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slot-reserved/35 bg-slot-reserved-bg/70 px-3.5 py-2 text-xs text-pk-ink">
                  <span>{locationNotice}</span>
                  {centerLocation && searchRadiusM === 500 && realModeActive && (
                    <button
                      type="button"
                      onClick={() => void loadRealParkingAt(centerLocation.lat, centerLocation.lng, centerLocation.label ?? "Selected area", 1000)}
                      className="rounded-full bg-pk-green-dark px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Expand to 1 km
                    </button>
                  )}
                </div>
              )}
            </div>

            {uiState === "loading" ? (
              <div className="grid gap-0 lg:grid-cols-[1.2fr_0.8fr] lg:gap-5">
                <div className="h-[44svh] min-h-[260px] max-h-[380px] animate-pulse bg-pk-pale/45 lg:h-[460px] lg:max-h-none lg:rounded-3xl lg:border lg:border-pk-line" />
                <div className="relative z-10 -mt-5 space-y-2.5 rounded-t-[1.75rem] bg-white p-3.5 shadow-[0_-10px_28px_-14px_rgba(21,70,59,0.2)] lg:mt-0 lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-20 animate-pulse rounded-2xl bg-pk-canvas/85" />
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Mobile: edge-to-edge map + overlapping bottom sheet. Desktop: side-by-side */}
                <div className="grid gap-0 lg:grid-cols-[1.2fr_0.8fr] lg:gap-5">
                  {/* Live Map — edge-to-edge on mobile, rounded card on desktop */}
                  <div className="relative h-[44svh] min-h-[260px] max-h-[370px] w-full overflow-hidden border-y border-pk-line/70 lg:h-[480px] lg:max-h-none lg:rounded-3xl lg:border lg:shadow-xs">
                    <div className="pointer-events-none absolute top-3 left-3 z-[1000] inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-pk-ink shadow-[0_2px_10px_rgba(21,70,59,0.14)] backdrop-blur-xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-slot-available pk-live-pulse" />
                      {filteredLots.length > 0
                        ? `${filteredLots.length} spots · ${searchRadiusM} m`
                        : "Mandya map"}
                    </div>

                    <ParkKaroMap
                      lots={filteredLots}
                      vehicle={vehicle}
                      onSelectLot={handleSelectLot}
                      centerLocation={centerLocation}
                      radiusMeters={centerLocation ? searchRadiusM : undefined}
                      showControls
                    />

                    {/* Subtle attribution strip only on desktop */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1000] hidden items-center justify-between bg-white/88 px-4 py-1.5 text-[11px] text-pk-muted backdrop-blur-xs lg:flex">
                      <span>Locations: OpenStreetMap · Tap any pin to open details</span>
                      <span>Drag or zoom</span>
                    </div>
                  </div>

                  {/* Nearby list bottom sheet rising directly over map on mobile */}
                  <div className="relative z-10 -mt-5 flex min-w-0 flex-col gap-2.5 rounded-t-[1.75rem] bg-white px-3.5 pt-2.5 pb-4 shadow-[0_-12px_32px_-16px_rgba(21,70,59,0.28)] lg:z-0 lg:mt-0 lg:max-h-[480px] lg:overflow-y-auto lg:rounded-none lg:bg-transparent lg:p-0 lg:pr-1 lg:shadow-none">
                    {/* Subtle sheet handle */}
                    <div className="mx-auto mb-0.5 h-1 w-10 rounded-full bg-pk-line lg:hidden" aria-hidden="true" />
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <h2 className="text-sm font-bold text-pk-ink">Nearby by distance</h2>
                      <span className="rounded-full bg-pk-pale/70 px-2.5 py-0.5 text-[10.5px] font-semibold text-pk-green-dark">
                        {vehicle === "two-wheeler" ? "Bike" : "Car"} · {filteredLots.length}
                      </span>
                    </div>

                    {filteredLots.length === 0 && (
                      <StateFeedbackCard
                        state="empty"
                        actionLabel={centerLocation && searchRadiusM === 500 ? "Search within 1 km" : "Search Mandya"}
                        onAction={() => {
                          if (centerLocation && searchRadiusM === 500 && realModeActive) {
                            void loadRealParkingAt(centerLocation.lat, centerLocation.lng, centerLocation.label ?? "Selected area", 1000);
                          } else {
                            setQuery(MANDYA_DEFAULT.label);
                            void loadRealParkingAt(MANDYA_DEFAULT.lat, MANDYA_DEFAULT.lng, MANDYA_DEFAULT.label, 500);
                          }
                        }}
                      />
                    )}

                    <div className="flex flex-col gap-2.5">
                      {filteredLots.map((lot, idx) => {
                        const counts = countSlots(lot.slots, vehicle);
                        const isFull = counts.available === 0;
                        return (
                          <button
                            key={lot.id}
                            type="button"
                            onClick={() => handleSelectLot(lot.id)}
                            style={{ animationDelay: `${Math.min(idx, 6) * 40}ms` }}
                            className="pk-fade-up group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-pk-line/90 bg-white p-2.5 text-left shadow-[0_1px_2px_rgba(21,70,59,0.04)] transition hover:border-pk-green/60 hover:bg-pk-pale/20 active:scale-[0.985] cursor-pointer"
                          >
                            <img
                              src={lot.photos[0]}
                              alt={lot.name}
                              className="h-[68px] w-[76px] shrink-0 rounded-xl object-cover"
                            />
                            <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 self-stretch py-0.5">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="truncate text-[13.5px] font-bold leading-snug text-pk-ink">
                                  {lot.name}
                                </h3>
                                <span className="shrink-0 rounded-full bg-pk-pale/65 px-2 py-0.5 text-[11px] font-bold text-pk-green-dark tabular-nums">
                                  {formatCurrency(lot.tariffs[vehicle].baseAmount)}/{lot.tariffs[vehicle].baseHours}h
                                </span>
                              </div>
                              <p className="truncate text-[11px] text-pk-muted">
                                {formatDistanceLabel(lot.distanceM, lot.distanceKm)} · {lot.walkMins} min walk
                              </p>
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                    isFull
                                      ? "bg-slot-occupied-bg text-slot-occupied"
                                      : "bg-slot-available-bg text-slot-available",
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "h-1.5 w-1.5 rounded-full",
                                      isFull ? "bg-slot-occupied" : "bg-slot-available",
                                    )}
                                  />
                                  {isFull ? "Full" : `${counts.available} free`}
                                </span>
                                <span className="inline-flex min-w-0 items-center gap-0.5 truncate text-[10.5px] font-semibold text-pk-green-dark">
                                  <span className="truncate">
                                    {lot.source === "osm"
                                      ? "Mapped"
                                      : lot.source === "osm-potential"
                                        ? (lot.osmParkingType ?? "Potential").split("·")[0]?.trim()
                                        : "Verified"}
                                  </span>
                                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-pk-muted transition group-hover:translate-x-0.5 group-hover:text-pk-green-dark" />
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: OFFLINE-READY QR PASS & ACTIVE TIMER (fallback only when no server pass) */}
        {tab === "pass" && !serverReceipts.some((r) => r.pass) && activeBooking && (
          <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-[0.95fr_1.05fr]">
            {/* Offline QR Pass */}
            <div className="rounded-[2rem] border border-pk-line bg-card p-6 text-center shadow-sm">
              <div className="flex items-center justify-between">
                <DemoPill label={activeBooking.offlineSaved ? "Saved offline" : "Online"} />
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slot-available">
                  <WifiOff className="h-3.5 w-3.5" /> Works offline
                </span>
              </div>

              <div className="mx-auto mt-6 grid h-56 w-56 place-items-center rounded-3xl border border-pk-line bg-white p-4 shadow-xs">
                <QRCodeSVG
                  value={`PARKKARO|${activeBooking.id}|${activeBooking.bayNumber}|${activeBooking.plate}`}
                  size={180}
                  fgColor="#193d37"
                  bgColor="#ffffff"
                  level="M"
                />
              </div>

              <p className="mt-4 inline-flex items-center rounded-full bg-pk-pale px-3.5 py-1 text-xs font-bold tracking-wider text-pk-green-dark">
                {activeBooking.id}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2.5 text-left">
                <div className="rounded-xl border border-pk-line bg-pk-canvas/70 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-pk-muted">Parking spot</p>
                  <p className="text-base font-bold text-pk-ink">{activeBooking.bayNumber}</p>
                </div>
                <div className="rounded-xl border border-pk-line bg-pk-canvas/70 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-pk-muted">Floor &amp; Zone</p>
                  <p className="text-sm font-bold text-pk-ink">
                    {activeBooking.floor} · {activeBooking.zone}
                  </p>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-pk-line bg-white p-3 text-left text-xs text-pk-muted">
                <p className="flex items-center gap-1.5 font-semibold text-pk-ink">
                  <Navigation className="h-3.5 w-3.5 text-pk-green" /> Entry directions
                </p>
                <p className="mt-1 leading-relaxed">{activeBooking.directions}</p>
              </div>
            </div>

            {/* Active parking timer & actions */}
            <div className="space-y-4">
              <div className="pk-dark-band rounded-[2rem] p-6 text-white shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-pk-lime">
                    <Timer className="h-4 w-4" /> Active session timer
                  </span>
                  <DemoPill label="Active" dark />
                </div>
                <p className="mt-5 font-mono text-5xl font-bold tracking-tight tabular-nums">
                  {formatTimer(elapsedSeconds)}
                </p>
                <p className="mt-2 text-xs text-white/75">
                  Booked for <strong className="text-white">{activeBooking.durationHours} hours</strong> ·{" "}
                  Free wait time {activeBooking.graceMins} mins
                </p>

                <div className="mt-6 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleExtendActive}
                    className="inline-flex items-center gap-1.5 rounded-full bg-pk-lime px-5 py-2.5 text-xs font-bold text-pk-deep transition hover:brightness-105"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Extend +1 hour
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptBooking(activeBooking)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    View receipt
                  </button>
                </div>
              </div>

              <div className="rounded-3xl border border-pk-line bg-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-pk-ink">{activeBooking.lotName}</h3>
                    <p className="text-xs text-pk-muted">{activeBooking.address}</p>
                  </div>
                  <p className="text-lg font-bold text-pk-green-dark">
                    {formatCurrency(activeBooking.totalAmount)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-pk-canvas px-3 py-1 border border-pk-line">
                    <Clock3 className="h-3.5 w-3.5 text-pk-green" />
                    {activeBooking.arrivalTime}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-pk-canvas px-3 py-1 border border-pk-line">
                    <IndianRupee className="h-3.5 w-3.5 text-pk-green" />
                    Plate: {activeBooking.plate}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setUiState("bay-occupied");
                    toast.warning("We saw your report — pick a free spot above.");
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-slot-occupied/35 bg-slot-occupied-bg/60 py-2.5 text-xs font-semibold text-slot-occupied transition hover:bg-slot-occupied-bg"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  Someone parked in my spot? Get a free one
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SERVER PASS QR (fallback to local card if empty) */}
        {tab === "pass" && serverReceipts.some((r) => r.pass) && (
          <div className="mx-auto max-w-2xl space-y-4">
            {serverReceipts
              .filter((r) => r.pass)
              .slice(0, 3)
              .map(({ booking, pass }) => (
                <PassCard
                  key={pass!.id}
                  booking={booking}
                  pass={pass!}
                  onCancelBeforeArrival={async () => {
                    const res = await cancelOrNoShowBookingServer({
                      data: { bookingId: booking.id, reason: "cancel_before_arrival" },
                    });
                    if (!res.ok) {
                      toast.error(res.error);
                    } else {
                      toast.success(
                        `Cancelled. Refunded ${formatCurrency(res.refundAmount)}, kept ${formatCurrency(res.keptFee)} pre-booking fee.`,
                      );
                      void refreshServerData();
                    }
                  }}
                  onSpotTakenMove={async () => {
                    const res = await reportSpotTakenServer({
                      data: { bookingId: booking.id, action: "move" },
                    });
                    if (!res.ok) toast.error(res.error);
                    else if ("movedToBay" in res) {
                      toast.success(`Moved you to free spot ${res.movedToBay}.`);
                      void refreshServerData();
                    }
                  }}
                  onSpotTakenRefund={async () => {
                    const res = await reportSpotTakenServer({
                      data: { bookingId: booking.id, action: "refund" },
                    });
                    if (!res.ok) toast.error(res.error);
                    else if ("refundAmount" in res) {
                      toast.success(`Full refund issued: ${formatCurrency(res.refundAmount)}.`);
                      void refreshServerData();
                    }
                  }}
                  onPayExtraTime={async () => {
                    const res = await createExtraTimeOrderServer({
                      data: { bookingId: booking.id },
                    });
                    if (!res.ok) toast.error(res.error);
                    else {
                      setExtraOrder(res.order);
                      setExtraModalOpen(true);
                    }
                  }}
                />
              ))}

            {serverPlaces.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pk-line bg-white p-4 text-xs">
                <span className="text-pk-muted">
                  Want to check spots before your next trip?
                </span>
                <Link
                  to="/radar"
                  className="inline-flex items-center gap-1.5 rounded-full bg-pk-pale px-3.5 py-1.5 font-semibold text-pk-green-dark hover:bg-pk-line/70"
                >
                  <Radar className="h-3.5 w-3.5" /> Open Spot Radar
                </Link>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PAYMENT HISTORY & RECEIPTS */}
        {tab === "history" && (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-pk-ink">Payment history &amp; receipts</h2>
                <p className="text-xs text-pk-muted">
                  Every booking payment, extra-time charge, failed attempt, and refund.
                </p>
              </div>
              <DemoPill label="Server receipts" />
            </div>

            {serverPayments.length > 0 && (
              <div className="space-y-2.5">
                {serverPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-pk-line bg-card p-4 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-pk-ink">{pay.lotName}</span>
                        <span className="text-pk-muted">Spot {pay.bayNumber}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold capitalize",
                            pay.status === "paid"
                              ? "bg-slot-available-bg text-slot-available"
                              : pay.status === "refunded"
                                ? "bg-pk-pale text-pk-green-dark"
                                : "bg-slot-occupied-bg text-slot-occupied",
                          )}
                        >
                          {pay.kind === "extra_time" ? "Extra time" : pay.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-pk-muted">
                        {pay.id} · Order {pay.orderId}
                        {pay.reason ? ` · ${pay.reason}` : ""}
                      </p>
                    </div>
                    <p
                      className={cn(
                        "text-base font-bold",
                        pay.kind === "refund"
                          ? "text-pk-green-dark"
                          : pay.status === "failed"
                            ? "text-slot-occupied"
                            : "text-pk-ink",
                      )}
                    >
                      {pay.kind === "refund" ? "+" : ""}
                      {formatCurrency(pay.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {bookings.map((b) => (
              <div
                key={b.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-pk-line bg-card p-5 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3.5">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-pk-pale text-pk-green-dark">
                    {b.category === "two-wheeler" ? (
                      <Bike className="h-5 w-5" />
                    ) : (
                      <CarFront className="h-5 w-5" />
                    )}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-pk-ink">{b.lotName}</h3>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize",
                          b.status === "active"
                            ? "bg-slot-available-bg text-slot-available"
                            : "bg-pk-canvas text-pk-muted border border-pk-line",
                        )}
                      >
                        {b.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-pk-muted">
                      {b.id} · Spot {b.bayNumber} · {b.arrivalTime} · {b.durationHours}h
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <p className="text-base font-bold text-pk-green-dark">
                    {formatCurrency(b.totalAmount)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReceiptBooking(b)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-ink hover:bg-pk-pale/50"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Receipt
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: PROFILE */}
        {tab === "profile" && (
          <div className="mx-auto max-w-3xl space-y-5">
            {/* Profile hero card */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-pk-line bg-card p-6">
              <div className="flex items-center gap-4">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-pk-green-dark text-xl font-bold text-white shadow-sm">
                  {(profile.name.trim()[0] ?? "D").toUpperCase()}
                </span>
                <div>
                  <h2 className="text-xl font-bold text-pk-ink">{profile.name || "Driver"}</h2>
                  <p className="text-xs text-pk-muted">{profile.phone}</p>
                  {profile.email && <p className="text-xs text-pk-muted">{profile.email}</p>}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  toast.success("Signed out.");
                  void navigate({ to: "/login", search: { role: "seeker", mode: "signin" } });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-ink hover:bg-pk-canvas cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>

            {/* Quick stats from server receipts */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-pk-line bg-card p-4 text-center">
                <p className="text-2xl font-bold text-pk-ink tabular-nums">
                  {serverReceipts.length}
                </p>
                <p className="text-[11px] font-medium text-pk-muted">Bookings</p>
              </div>
              <div className="rounded-2xl border border-pk-line bg-card p-4 text-center">
                <p className="text-2xl font-bold text-pk-green-dark tabular-nums">
                  {serverReceipts.filter((r) => r.pass?.active).length}
                </p>
                <p className="text-[11px] font-medium text-pk-muted">Active passes</p>
              </div>
              <div className="rounded-2xl border border-pk-line bg-card p-4 text-center">
                <p className="text-2xl font-bold text-pk-ink tabular-nums">
                  {formatCurrency(
                    serverPayments
                      .filter((p) => p.status === "paid")
                      .reduce((acc, p) => acc + p.amount, 0),
                  )}
                </p>
                <p className="text-[11px] font-medium text-pk-muted">Total paid</p>
              </div>
            </div>

            {/* Edit personal details */}
            <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-4">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-pk-green" />
                <h3 className="text-base font-bold text-pk-ink">Your details</h3>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="seeker-name" className="text-xs font-semibold text-pk-muted">
                    Full name
                  </label>
                  <Input
                    id="seeker-name"
                    value={profile.name}
                    onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Your name"
                    className="h-11 rounded-2xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="seeker-phone" className="text-xs font-semibold text-pk-muted">
                    Mobile number
                  </label>
                  <Input
                    id="seeker-phone"
                    value={profile.phone}
                    onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="h-11 rounded-2xl"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="seeker-email" className="text-xs font-semibold text-pk-muted">
                  Email (optional, for receipts)
                </label>
                <Input
                  id="seeker-email"
                  type="email"
                  value={profile.email}
                  onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                  placeholder="you@example.com"
                  className="h-11 rounded-2xl"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  saveSeekerProfile(profile);
                  toast.success("Profile saved.");
                }}
                className="pk-btn-gradient h-10 rounded-full px-6 text-xs font-semibold text-white cursor-pointer"
              >
                Save details
              </button>
            </div>

            {/* Your vehicles (up to 2) */}
            <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-pk-ink">Your vehicles</h3>
                  <p className="text-xs text-pk-muted">Save up to 2 bikes or cars.</p>
                </div>
                <span className="rounded-full bg-pk-pale px-2.5 py-0.5 text-[11px] font-bold text-pk-green-dark">
                  {savedVehicles.length}/2 saved
                </span>
              </div>

              {savedVehicles.length > 0 && (
                <div className="space-y-2.5">
                  {savedVehicles.map((v, idx) => (
                    <div
                      key={`${v.plate}-${idx}`}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5",
                        plate === v.plate
                          ? "border-pk-green bg-pk-pale/55"
                          : "border-pk-line bg-pk-canvas/60",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-pk-green-dark border border-pk-line">
                          {v.category === "two-wheeler" ? (
                            <Bike className="h-4 w-4" />
                          ) : (
                            <CarFront className="h-4 w-4" />
                          )}
                        </span>
                        <div>
                          <p className="text-sm font-bold text-pk-ink">{v.model || (v.category === "two-wheeler" ? "Bike" : "Car")}</p>
                          <p className="font-mono text-xs text-pk-muted">{v.plate}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setVehicle(v.category);
                            setPlate(v.plate);
                            setModelName(v.model);
                            saveActiveVehicle(v);
                            toast.success(`Using ${v.plate}.`);
                          }}
                          className={cn(
                            "rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer",
                            plate === v.plate
                              ? "bg-pk-green-dark text-white"
                              : "border border-pk-line bg-white text-pk-ink hover:bg-pk-pale",
                          )}
                        >
                          {plate === v.plate ? "Active" : "Use"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${v.plate}`}
                          onClick={() => {
                            const next = savedVehicles.filter((_, i) => i !== idx);
                            setSavedVehicles(next);
                            saveSavedVehicles(next);
                            toast.success(`Removed ${v.plate}.`);
                          }}
                          className="grid h-8 w-8 place-items-center rounded-full border border-pk-line bg-white text-pk-muted hover:text-slot-occupied cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {savedVehicles.length < 2 && (
                <div className="space-y-3 rounded-2xl border border-dashed border-pk-line bg-pk-canvas/45 p-4">
                  <div className="inline-flex rounded-full border border-pk-line bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setNewVehType("two-wheeler")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold cursor-pointer",
                        newVehType === "two-wheeler"
                          ? "bg-pk-green-dark text-white"
                          : "text-pk-muted",
                      )}
                    >
                      <Bike className="h-3.5 w-3.5" /> Bike
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewVehType("four-wheeler")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold cursor-pointer",
                        newVehType === "four-wheeler"
                          ? "bg-pk-green-dark text-white"
                          : "text-pk-muted",
                      )}
                    >
                      <CarFront className="h-3.5 w-3.5" /> Car
                    </button>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Input
                      value={newVehPlate}
                      onChange={(e) => setNewVehPlate(e.target.value.toUpperCase())}
                      placeholder="Number plate (e.g. KA 11 AB 1234)"
                      className="h-10 rounded-xl font-mono uppercase"
                    />
                    <Input
                      value={newVehModel}
                      onChange={(e) => setNewVehModel(e.target.value)}
                      placeholder="Model (e.g. Honda Activa)"
                      className="h-10 rounded-xl"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const cleanPlate = newVehPlate.trim().toUpperCase();
                      if (cleanPlate.length < 4) {
                        toast.error("Enter a valid vehicle number.");
                        return;
                      }
                      const entry = {
                        category: newVehType,
                        plate: cleanPlate,
                        model: newVehModel.trim() || (newVehType === "two-wheeler" ? "Bike" : "Car"),
                      };
                      const next = [...savedVehicles, entry].slice(0, 2);
                      setSavedVehicles(next);
                      saveSavedVehicles(next);
                      setVehicle(entry.category);
                      setPlate(entry.plate);
                      setModelName(entry.model);
                      saveActiveVehicle(entry);
                      setNewVehPlate("");
                      setNewVehModel("");
                      toast.success(`Added ${entry.plate}.`);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-pk-green-dark px-4 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add vehicle
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Shared Mobile Bottom Nav */}
      <SeekerMobileNav active={tab} onSelectSeekerTab={goToTab} />

      <BookingCheckoutModal
        open={extraModalOpen}
        onOpenChange={setExtraModalOpen}
        order={extraOrder}
        summaryTitle="Pay extra parking time before exit."
        parkingCharge={extraOrder?.amountRupees ?? 0}
        preBookingFee={0}
        onSuccess={() => {
          toast.success("Extra time paid! Your pass is cleared for exit.");
          void refreshServerData();
        }}
        onFailed={(msg) => toast.error(msg)}
      />

      {/* Vehicle Setup Dialog */}
      <Dialog open={vehicleModalOpen} onOpenChange={setVehicleModalOpen}>
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Your vehicles</DialogTitle>
            <DialogDescription>
              Switch between your registered vehicles or edit details.
            </DialogDescription>
          </DialogHeader>

          {savedVehicles.length > 0 && (
            <div className="space-y-2 pt-1">
              {savedVehicles.map((v, idx) => (
                <button
                  key={`${v.plate}-${idx}`}
                  type="button"
                  onClick={() => {
                    setVehicle(v.category);
                    setPlate(v.plate);
                    setModelName(v.model);
                    saveActiveVehicle({ category: v.category, plate: v.plate, model: v.model });
                    setVehicleModalOpen(false);
                    toast.success(`Switched to ${v.model} (${v.plate}).`);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-2xl border p-3 text-left text-xs transition cursor-pointer",
                    plate === v.plate
                      ? "border-pk-green bg-pk-pale/70 text-pk-green-dark"
                      : "border-pk-line bg-white text-pk-ink hover:border-pk-green/40",
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    {v.category === "two-wheeler" ? (
                      <Bike className="h-4 w-4 text-pk-green" />
                    ) : (
                      <CarFront className="h-4 w-4 text-pk-green-dark" />
                    )}
                    <span>
                      <span className="block font-bold">{v.model}</span>
                      <span className="text-[11px] text-pk-muted">{v.plate}</span>
                    </span>
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold">
                    {v.category === "two-wheeler" ? "Bike" : "Car"}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setVehicle("two-wheeler")}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-xs font-semibold",
                vehicle === "two-wheeler"
                  ? "border-pk-green bg-pk-pale text-pk-green-dark"
                  : "border-pk-line text-pk-muted",
              )}
            >
              <Bike className="h-5 w-5" /> Bike
            </button>
            <button
              type="button"
              onClick={() => setVehicle("four-wheeler")}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-xs font-semibold",
                vehicle === "four-wheeler"
                  ? "border-pk-green bg-pk-pale text-pk-green-dark"
                  : "border-pk-line text-pk-muted",
              )}
            >
              <CarFront className="h-5 w-5" /> Car
            </button>
          </div>
          <Input
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
            className="mt-1 h-10 rounded-xl font-semibold uppercase tracking-wider"
            placeholder="KA 03 MQ 4821"
          />
          <Input
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
            className="mt-1 h-10 rounded-xl"
            placeholder="Model name (e.g. Hyundai Creta)"
          />
          <button
            type="button"
            onClick={() => {
              saveActiveVehicle({ category: vehicle, plate, model: modelName });
              setVehicleModalOpen(false);
              toast.success("Vehicle updated.");
            }}
            className="mt-2 h-10 w-full rounded-full bg-pk-green-dark text-xs font-semibold text-white"
          >
            Save vehicle
          </button>
        </DialogContent>
      </Dialog>

      {/* Receipt Dialog */}
      <Dialog open={Boolean(receiptBooking)} onOpenChange={(o) => !o && setReceiptBooking(null)}>
        <DialogContent className="max-w-sm rounded-3xl">
          {receiptBooking && (
            <>
              <DialogHeader>
                <div className="mx-auto mb-2 grid h-11 w-11 place-items-center rounded-full bg-slot-available-bg text-slot-available">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <DialogTitle className="text-center">₹ Receipt</DialogTitle>
                <DialogDescription className="text-center">
                  {receiptBooking.id} · {receiptBooking.lotName}
                </DialogDescription>
              </DialogHeader>
              <div className="mt-3 space-y-2.5 rounded-2xl border border-pk-line bg-pk-canvas/60 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-pk-muted">Parking spot</span>
                  <strong className="text-pk-ink">{receiptBooking.bayNumber}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-pk-muted">Vehicle</span>
                  <strong className="text-pk-ink">{receiptBooking.plate}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-pk-muted">Duration</span>
                  <strong className="text-pk-ink">{receiptBooking.durationHours} hrs</strong>
                </div>
                <div className="flex justify-between border-t border-pk-line pt-2.5 text-sm">
                  <span className="font-bold text-pk-ink">Total</span>
                  <strong className="text-pk-green-dark">
                    {formatCurrency(receiptBooking.totalAmount)}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  toast.success("Receipt summary ready to share.");
                  setReceiptBooking(null);
                }}
                className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pk-green-dark text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Done
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
