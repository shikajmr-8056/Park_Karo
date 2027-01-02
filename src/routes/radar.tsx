import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bike,
  Camera,
  CarFront,
  Clock3,
  Loader2,
  MapPin,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Umbrella,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { SeekerHeader, SeekerMobileNav } from "@/components/parkkaro/seeker-header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency, type VehicleCategory } from "@/lib/parking-domain";
import { geocodeLocation, type GeoPlace } from "@/lib/real-parking-search";
import { loadActiveVehicle, saveActiveVehicle } from "@/lib/seeker-store";
import { getSpotRadarServer, listPlacesServer } from "@/lib/parkkaro-api";
import type {
  RadarChanceLevel,
  ServerPlace,
  SpotRadarResult,
} from "@/lib/parkkaro-types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/radar")({
  head: () => ({
    meta: [
      { title: "Spot Radar — ParkKaro" },
      {
        name: "description",
        content: "Check your chance of finding a parking spot before you leave.",
      },
    ],
  }),
  component: SpotRadarPage,
});

function chanceMeta(chance: RadarChanceLevel | null) {
  if (chance === "High") {
    return {
      label: "High chance",
      sub: "Under 60% filled",
      badge: "bg-slot-available-bg text-slot-available border-slot-available/40",
      barColor: "#1b7e58",
    };
  }
  if (chance === "Medium") {
    return {
      label: "Medium chance",
      sub: "60% to 85% filled",
      badge: "bg-slot-reserved-bg text-slot-reserved border-slot-reserved/40",
      barColor: "#d97706",
    };
  }
  if (chance === "Low") {
    return {
      label: "Low chance",
      sub: "Over 85% filled",
      badge: "bg-slot-occupied-bg text-slot-occupied border-slot-occupied/40",
      barColor: "#dc2626",
    };
  }
  if (chance === "None") {
    return {
      label: "No spots left",
      sub: "100% filled",
      badge: "bg-slot-blocked-bg text-slot-blocked border-slot-blocked/40",
      barColor: "#6b7280",
    };
  }
  return {
    label: "No live data",
    sub: "Not on ParkKaro yet",
    badge: "bg-pk-canvas text-pk-muted border-pk-line",
    barColor: "#9ca3af",
  };
}

function defaultArrivalInputValue() {
  const d = new Date(Date.now() + 30 * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function SpotRadarPage() {
  const [places, setPlaces] = useState<ServerPlace[]>([]);
  const [query, setQuery] = useState("PES College Main Deck");
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | undefined>("pk-mandya-pes");
  const [selectedLabel, setSelectedLabel] = useState("PES College Main Deck");
  const [arrivalInput, setArrivalInput] = useState(defaultArrivalInputValue);
  const [durationHours, setDurationHours] = useState(2);
  const [vehicle, setVehicle] = useState<VehicleCategory>("four-wheeler");
  const [plate, setPlate] = useState("KA 03 MQ 4821");
  const [modelName, setModelName] = useState("");
  const [suggestions, setSuggestions] = useState<GeoPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SpotRadarResult | null>(null);

  useEffect(() => {
    const saved = loadActiveVehicle();
    setVehicle(saved.category);
    setPlate(saved.plate);
    setModelName(saved.model);

    const init = async () => {
      try {
        const list = await listPlacesServer();
        setPlaces(list);
        if (list[0]) {
          setSelectedPlaceId(list[0].id);
          setSelectedLabel(list[0].name);
          setQuery(list[0].name);
        }
      } catch {
        toast.error("Could not load ParkKaro places.");
      }
    };
    void init();
  }, []);

  const runRadar = async (opts?: { lotId?: string | undefined; placeName?: string | undefined }) => {
    const targetName = opts?.placeName ?? selectedLabel ?? query.trim();
    if (!targetName) {
      toast.error("Enter a destination first.");
      return;
    }
    setLoading(true);
    try {
      const arrivalIso = new Date(arrivalInput).toISOString();
      const res = await getSpotRadarServer({
        data: {
          lotId: opts ? opts.lotId : selectedPlaceId,
          placeName: targetName,
          arrivalTimeIso: arrivalIso,
          durationHours,
          vehicle,
        },
      });
      setResult(res);
    } catch {
      toast.error("Could not check Spot Radar right now.");
    } finally {
      setLoading(false);
    }
  };

  // Run automatically once places load or inputs change
  useEffect(() => {
    if (places.length > 0 && selectedPlaceId) {
      void runRadar({ lotId: selectedPlaceId, placeName: selectedLabel });
    }
  }, [places.length, selectedPlaceId, vehicle, durationHours, arrivalInput]);

  const handleSearchAddress = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    // Match ParkKaro place by name first
    const localMatch = places.find(
      (p) =>
        p.name.toLowerCase().includes(trimmed.toLowerCase()) ||
        p.area.toLowerCase().includes(trimmed.toLowerCase()),
    );
    if (localMatch) {
      setSelectedPlaceId(localMatch.id);
      setSelectedLabel(localMatch.name);
      setSuggestions([]);
      void runRadar({ lotId: localMatch.id, placeName: localMatch.name });
      return;
    }
    // Otherwise look up outside place via OSM -> returns "No live data"
    const geo = await geocodeLocation(trimmed);
    if (geo.length > 0) {
      setSuggestions(geo.slice(0, 4));
      setSelectedPlaceId(undefined);
      setSelectedLabel(geo[0]!.label);
      void runRadar({ lotId: undefined, placeName: geo[0]!.label });
    } else {
      setSelectedPlaceId(undefined);
      setSelectedLabel(trimmed);
      void runRadar({ lotId: undefined, placeName: trimmed });
    }
  };

  const meta = result ? chanceMeta(result.chance) : null;

  return (
    <div className="min-h-screen bg-pk-canvas pb-24 text-pk-ink md:pb-10">
      {/* Shared Seeker Header */}
      <SeekerHeader
        active="radar"
        vehicle={vehicle}
        plate={plate}
        onChangeVehicle={(nextVehicle) => {
          setVehicle(nextVehicle);
          saveActiveVehicle({ category: nextVehicle, plate, model: modelName });
        }}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-pk-green">
              <Radar className="h-3.5 w-3.5" />
              Spot Radar
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-pk-ink">
              Check if a spot will be free before you leave
            </h1>
          </div>
          {result?.isSampleData && (
            <span className="rounded-full border border-slot-reserved/40 bg-slot-reserved-bg px-3 py-1 text-[11px] font-bold text-slot-reserved">
              Sample data
            </span>
          )}
        </div>

        {/* Inputs card */}
        <div className="rounded-3xl border border-pk-line bg-card p-5 space-y-4">
          <div className="grid gap-4 md:grid-cols-[1.4fr_0.9fr_0.6fr_0.7fr]">
            <div className="space-y-1.5">
              <Label htmlFor="radar-dest">Destination</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pk-muted" />
                  <Input
                    id="radar-dest"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSearchAddress();
                    }}
                    placeholder="Search a parking place or area"
                    className="h-11 rounded-2xl pl-9"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleSearchAddress()}
                  className="shrink-0 rounded-2xl bg-pk-green-dark px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  Check
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="radar-time">Arrival time</Label>
              <Input
                id="radar-time"
                type="datetime-local"
                value={arrivalInput}
                onChange={(e) => setArrivalInput(e.target.value)}
                className="h-11 rounded-2xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="radar-dur">Duration</Label>
              <select
                id="radar-dur"
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className="flex h-11 w-full rounded-2xl border border-input bg-background px-3 text-sm font-medium"
              >
                {[1, 2, 3, 4, 6, 8].map((h) => (
                  <option key={h} value={h}>
                    {h} {h === 1 ? "hour" : "hours"}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Vehicle</Label>
              <div className="grid grid-cols-2 gap-1 rounded-2xl border border-pk-line bg-pk-canvas p-1 h-11">
                <button
                  type="button"
                  onClick={() => setVehicle("two-wheeler")}
                  className={cn(
                    "inline-flex items-center justify-center gap-1 rounded-xl text-xs font-semibold transition cursor-pointer",
                    vehicle === "two-wheeler"
                      ? "bg-pk-green-dark text-white"
                      : "text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <Bike className="h-3.5 w-3.5" /> Bike
                </button>
                <button
                  type="button"
                  onClick={() => setVehicle("four-wheeler")}
                  className={cn(
                    "inline-flex items-center justify-center gap-1 rounded-xl text-xs font-semibold transition cursor-pointer",
                    vehicle === "four-wheeler"
                      ? "bg-pk-green-dark text-white"
                      : "text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <CarFront className="h-3.5 w-3.5" /> Car
                </button>
              </div>
            </div>
          </div>

          {/* Quick-pick ParkKaro places */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-pk-muted mr-1">ParkKaro places:</span>
            {places.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPlaceId(p.id);
                  setSelectedLabel(p.name);
                  setQuery(p.name);
                  setSuggestions([]);
                }}
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer",
                  selectedPlaceId === p.id
                    ? "bg-pk-green-dark text-white"
                    : "border border-pk-line bg-pk-canvas text-pk-ink hover:bg-pk-pale/70",
                )}
              >
                {p.name}
              </button>
            ))}
          </div>

          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-pk-line pt-3">
              {suggestions.map((s) => (
                <button
                  key={`${s.lat}-${s.lng}`}
                  type="button"
                  onClick={() => {
                    setSelectedPlaceId(undefined);
                    setSelectedLabel(s.label);
                    setQuery(s.label);
                    setSuggestions([]);
                    void runRadar({ lotId: undefined, placeName: s.label });
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-pk-line bg-white px-3 py-1 text-[11px] font-medium text-pk-muted hover:text-pk-ink cursor-pointer"
                >
                  <MapPin className="h-3 w-3" /> {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Results */}
        {loading ? (
          <div className="grid place-items-center rounded-3xl border border-pk-line bg-card p-12 text-sm text-pk-muted">
            <Loader2 className="mb-2 h-5 w-5 animate-spin text-pk-green-dark" />
            Checking live and past bookings…
          </div>
        ) : result && !result.isParkKaroPlace ? (
          <div className="rounded-3xl border border-pk-line bg-card p-8 text-center space-y-2">
            <span className="inline-flex rounded-full bg-pk-canvas border border-pk-line px-3.5 py-1 text-xs font-bold text-pk-muted">
              No live data
            </span>
            <h2 className="text-xl font-bold text-pk-ink">{result.placeName}</h2>
            <p className="mx-auto max-w-md text-xs text-pk-muted">
              Only ParkKaro places show live parking chances. Pick one of the ParkKaro places above
              to see busy hours and free spots.
            </p>
          </div>
        ) : result && meta ? (
          <div className="space-y-5">
            {/* Summary banner */}
            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-pk-ink">{result.placeName}</h2>
                    <p className="mt-0.5 text-xs text-pk-muted">{result.dataNote}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={cn(
                        "rounded-full border px-4 py-1.5 text-sm font-bold",
                        meta.badge,
                      )}
                    >
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-pk-muted">
                      {result.fillPercent}% filled · {meta.sub}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-slot-available-bg p-3 text-center">
                    <p className="text-2xl font-bold text-slot-available tabular-nums">
                      {result.freeSpots}
                    </p>
                    <p className="text-[11px] font-semibold text-slot-available">Free spots</p>
                  </div>
                  <div className="rounded-2xl bg-slot-reserved-bg p-3 text-center">
                    <p className="text-2xl font-bold text-slot-reserved tabular-nums">
                      {result.bookedSpots}
                    </p>
                    <p className="text-[11px] font-semibold text-slot-reserved">Booked / filled</p>
                  </div>
                  <div className="rounded-2xl bg-pk-canvas p-3 text-center">
                    <p className="text-2xl font-bold text-pk-ink tabular-nums">
                      {result.totalSpots}
                    </p>
                    <p className="text-[11px] font-semibold text-pk-muted">
                      Total {vehicle === "two-wheeler" ? "bike" : "car"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-pk-line pt-4 text-xs">
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 font-semibold text-pk-ink">
                      <Sparkles className="h-3.5 w-3.5 text-pk-green" />
                      Best time to come:{" "}
                      <span className="text-pk-green-dark">
                        {result.bestTimeToCome ?? "No quiet hour today"}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5 text-pk-muted">
                      <Clock3 className="h-3.5 w-3.5" />
                      Busy hours:{" "}
                      {result.busyHours.length > 0
                        ? result.busyHours.slice(0, 6).join(", ")
                        : "None expected"}
                    </p>
                  </div>

                  {result.lotId && (
                    <Link
                      to="/parking/$lotId"
                      params={{ lotId: result.lotId }}
                      className="pk-btn-gradient inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold text-white"
                    >
                      Book spot <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>

              {/* Hourly chart */}
              <div className="rounded-3xl border border-pk-line bg-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-pk-ink">Hourly chance chart</h3>
                  {result.expectedBusyDay && (
                    <span className="rounded-full bg-slot-occupied-bg px-2.5 py-0.5 text-[10.5px] font-bold text-slot-occupied">
                      Expected busy
                    </span>
                  )}
                </div>
                <div className="h-[210px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={result.hourlyChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#d9e6e1" />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#5a726d" }} interval={2} />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 10, fill: "#5a726d" }}
                        tickFormatter={(v) => `${v}%`}
                      />
                      <ChartTooltip
                        formatter={(value: number) => [`${value}% filled`, "Crowd"]}
                      />
                      <Bar dataKey="fillPercent" radius={[6, 6, 0, 0]}>
                        {result.hourlyChart.map((entry) => (
                          <Cell
                            key={entry.hour}
                            fill={chanceMeta(entry.chance).barColor}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10.5px] text-pk-muted">
                  Green: under 60% · Amber: 60–85% · Red: over 85% filled.
                </p>
              </div>
            </div>

            {/* Up to 3 better alternatives within 1 km */}
            {result.chance !== "High" && result.alternatives.length > 0 && (
              <div className="rounded-3xl border border-pk-line bg-card p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-pk-ink">
                    Better places within 1 km
                  </h3>
                  <p className="text-xs text-pk-muted">
                    Ranked by free chance, walk time, cover, guard/CCTV, and price.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  {result.alternatives.map((alt) => {
                    const am = chanceMeta(alt.chance);
                    return (
                      <div
                        key={alt.lotId}
                        className="flex flex-col justify-between rounded-2xl border border-pk-line bg-pk-canvas/55 p-4 space-y-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-bold text-pk-ink">{alt.name}</h4>
                              <p className="text-[11px] text-pk-muted">
                                {alt.distanceM} m · {alt.walkMins} min walk
                              </p>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                                am.badge,
                              )}
                            >
                              {alt.chance}
                            </span>
                          </div>

                          <p className="text-xs font-semibold text-pk-green-dark">
                            {alt.freeSpots}/{alt.totalSpots} free ·{" "}
                            {formatCurrency(alt.priceForDuration)} for {durationHours}h
                          </p>

                          <div className="flex flex-wrap gap-1.5 pt-1 text-[10.5px] font-medium text-pk-muted">
                            {alt.amenities.covered && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-white border border-pk-line px-2 py-0.5">
                                <Umbrella className="h-3 w-3 text-pk-green" /> Covered
                              </span>
                            )}
                            {alt.amenities.hasGuard && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-white border border-pk-line px-2 py-0.5">
                                <ShieldCheck className="h-3 w-3 text-pk-green" /> Guard
                              </span>
                            )}
                            {alt.amenities.hasCctv && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-white border border-pk-line px-2 py-0.5">
                                <Camera className="h-3 w-3 text-pk-green" /> CCTV
                              </span>
                            )}
                          </div>
                        </div>

                        <Link
                          to="/parking/$lotId"
                          params={{ lotId: alt.lotId }}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-pk-green-dark text-xs font-semibold text-white hover:bg-pk-green"
                        >
                          Book here <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>

      {/* Shared Mobile Bottom Nav */}
      <SeekerMobileNav active="radar" />
    </div>
  );
}
