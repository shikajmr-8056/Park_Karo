import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Bike,
  Building2,
  CarFront,
  FileText,
  Layers3,
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  Radio,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import {
  DemoPill,
  ParkKaroLogo,
} from "@/components/parkkaro/parkkaro-shared";
import { OwnerAnalyticsDashboard } from "@/components/parkkaro/owner-analytics-dashboard";
import { OwnerScanPanel } from "@/components/parkkaro/owner-scan-panel";
import { OwnerSlotManager } from "@/components/parkkaro/owner-slot-manager";
import {
  draftFromSavedRecord,
  PlanMyParkingFlow,
} from "@/components/parkkaro/plan-my-parking";
import { listPlacesServer, updatePlaceSettingsServer } from "@/lib/parkkaro-api";
import type { ServerPlace } from "@/lib/parkkaro-types";
import {
  loadCustomOwnerLots,
  loadOwnerPlanRecords,
  loadOwnerProfile,
  saveCustomOwnerLot,
  type SavedOwnerPlanRecord,
} from "@/lib/owner-store";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  DEMO_LOTS,
  type DemoLot,
  type FloorCode,
  INITIAL_OWNER_DEVICES,
  type OwnerDevice,
} from "@/lib/parkkaro-data";
import {
  calculateParkingCharge,
  calculateVehicleAllocation,
  DEFAULT_TARIFFS,
  formatCurrency,
  type Tariff,
} from "@/lib/parking-domain";
import { cn } from "@/lib/utils";

type OwnerTab = "dashboard" | "property" | "spots" | "scan" | "devices";

function normalizeOwnerTab(raw: unknown): OwnerTab {
  if (raw === "planner" || raw === "property") return "property";
  if (raw === "bays" || raw === "pricing" || raw === "spots") return "spots";
  if (raw === "scan") return "scan";
  if (raw === "devices") return "devices";
  return "dashboard";
}

export const Route = createFileRoute("/owner")({
  validateSearch: (search: Record<string, unknown>): { tab?: OwnerTab } => ({
    tab: normalizeOwnerTab(search["tab"]),
  }),
  head: () => ({
    meta: [
      { title: "Owner Dashboard — ParkKaro" },
      { name: "description", content: "Manage places, parking spots, bike and car space, charges, and gates." },
    ],
  }),
  component: OwnerPage,
});

function OwnerPage() {
  const { tab: searchTab } = Route.useSearch();
  const navigate = useNavigate();
  const tab: OwnerTab = searchTab ?? "dashboard";
  const setTab = (nextTab: OwnerTab) => {
    void navigate({ to: "/owner", search: { tab: nextTab } });
  };
  const [lots, setLots] = useState<DemoLot[]>(DEMO_LOTS.slice(0, 2));
  const [planRecords, setPlanRecords] = useState<SavedOwnerPlanRecord[]>([]);
  const [ownerProfile, setOwnerProfile] = useState<{ name: string; phone: string }>({
    name: "Owner",
    phone: "+91 98765 43210",
  });
  const [activeLotId, setActiveLotId] = useState<string>(DEMO_LOTS[0]!.id);
  const [activeFloor, setActiveFloor] = useState<FloorCode>("B1");
  const [propertyView, setPropertyView] = useState<"plan" | "quick">("plan");

  // Hydrate owner-submitted plans & custom lots from sessionStorage
  useEffect(() => {
    const customLots = loadCustomOwnerLots();
    const records = loadOwnerPlanRecords();
    const profile = loadOwnerProfile();
    if (profile) setOwnerProfile(profile);
    setPlanRecords(records);
    if (customLots.length > 0) {
      setLots([...customLots, ...DEMO_LOTS.slice(0, 2)]);
      setActiveLotId(customLots[0]!.id);
      setActiveFloor(customLots[0]!.floors[0] ?? "B1");
    }
  }, []);

  // Allocation planner state (capped at 60% max two-wheeler)
  const [usableArea, setUsableArea] = useState(900);
  const [twoWheelerPct, setTwoWheelerPct] = useState(45);

  // Tariff & hours state
  const [twoWheelerTariff, setTwoWheelerTariff] = useState<Tariff>({ ...DEFAULT_TARIFFS["two-wheeler"] });
  const [carTariff, setCarTariff] = useState<Tariff>({ ...DEFAULT_TARIFFS["four-wheeler"] });
  const [is24x7, setIs24x7] = useState(true);
  const [openTime, setOpenTime] = useState("06:00");
  const [closeTime, setCloseTime] = useState("23:00");

  // Add property state
  const [propName, setPropName] = useState("");
  const [propArea, setPropArea] = useState("");
  const [propAddress, setPropAddress] = useState("");
  const [propPhotos, setPropPhotos] = useState<string[]>(["parking-entry-front.jpg"]);
  const [propDocs, setPropDocs] = useState<string[]>(["ownership-proof.pdf"]);

  // Gate & sensor devices
  const [devices, setDevices] = useState<OwnerDevice[]>(INITIAL_OWNER_DEVICES);

  // Server-backed place settings (pre-booking fee, covered, guard, CCTV, Expected busy day)
  const [serverPlaces, setServerPlaces] = useState<ServerPlace[]>([]);
  const [preBookingFee, setPreBookingFee] = useState(20);
  const [covered, setCovered] = useState(true);
  const [hasGuard, setHasGuard] = useState(true);
  const [hasCctv, setHasCctv] = useState(true);
  const [busyDateInput, setBusyDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [expectedBusyDates, setExpectedBusyDates] = useState<string[]>([]);

  useEffect(() => {
    void listPlacesServer()
      .then((list) => {
        setServerPlaces(list);
        const match = list.find((p) => p.id === activeLotId) ?? list[0];
        if (match) {
          setPreBookingFee(match.preBookingFee);
          setCovered(match.amenities.covered);
          setHasGuard(match.amenities.hasGuard);
          setHasCctv(match.amenities.hasCctv);
          setExpectedBusyDates(match.expectedBusyDates);
        }
      })
      .catch(() => {});
  }, [activeLotId]);

  const activeLot = lots.find((l) => l.id === activeLotId) ?? lots[0]!;
  const allocation = useMemo(
    () => calculateVehicleAllocation(usableArea, twoWheelerPct),
    [usableArea, twoWheelerPct],
  );

  const handleAddProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!propName.trim() || !propArea.trim()) {
      toast.error("Add a property name and neighbourhood first.");
      return;
    }
    const newId = `custom-${Date.now()}`;
    const newLot: DemoLot = {
      ...DEMO_LOTS[0]!,
      id: newId,
      name: propName.trim(),
      area: propArea.trim(),
      address: propAddress.trim() || `${propArea.trim()}, Bengaluru`,
      verificationStatus: "Pending review",
      twoWheelerPercent: allocation.twoWheelerPercent,
      floors: ["B1"],
      slots: DEMO_LOTS[0]!.slots.filter((s) => s.floor === "B1").map((s) => ({
        ...s,
        id: `${newId}-${s.bayNumber}`,
        status: "available",
      })),
    };
    setLots((prev) => [newLot, ...prev]);
    setActiveLotId(newId);
    setPropName("");
    setPropArea("");
    setPropAddress("");
    toast.success(`${newLot.name} submitted for admin verification.`);
    setTab("spots");
  };

  const handlePingDevice = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: "Online", lastPing: "Just now" } : d)),
    );
    toast.success(`Device ${id} responded online.`);
  };

  return (
    <div className="min-h-screen bg-pk-canvas pb-24 text-pk-ink md:pb-10">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-pk-line bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/">
              <ParkKaroLogo size="sm" />
            </Link>
            <DemoPill label="Owner Portal" className="hidden sm:inline-flex" />
          </div>

          <nav className="hidden items-center gap-1 rounded-full border border-pk-line bg-pk-canvas p-1 lg:flex">
            {(
              [
                { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
                { id: "property", label: "Add & plan", icon: MapIcon },
                { id: "spots", label: "Spots & charges", icon: Layers3 },
                { id: "scan", label: "Gate scan", icon: ScanLine },
                { id: "devices", label: "Gates & sensors", icon: Radio },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                    tab === item.id
                      ? "bg-pk-green-dark text-white"
                      : "text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <span className="hidden w-12 lg:block" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Property selector bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-pk-green">
              Active property
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-pk-ink">{activeLot.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lots.map((lot) => (
              <button
                key={lot.id}
                type="button"
                onClick={() => {
                  setActiveLotId(lot.id);
                  setActiveFloor(lot.floors[0] ?? "B1");
                }}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                  lot.id === activeLot.id
                    ? "bg-pk-green-dark text-white"
                    : "border border-pk-line bg-white text-pk-muted hover:text-pk-ink",
                )}
              >
                {lot.name}
              </button>
            ))}
          </div>
        </div>

        {/* Tablet tab strip (desktop uses top nav; phone uses fixed bottom bar) */}
        <div className="mb-5 hidden gap-1.5 overflow-x-auto pb-1 md:flex lg:hidden">
          {(
            [
              { id: "dashboard", label: "Dashboard" },
              { id: "property", label: "Add & plan" },
              { id: "spots", label: "Spots & charges" },
              { id: "scan", label: "Gate scan" },
              { id: "devices", label: "Gates" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold",
                tab === item.id
                  ? "bg-pk-green-dark text-white"
                  : "border border-pk-line bg-white text-pk-muted",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* DASHBOARD — Creator Dashboard layout in ParkKaro forest-green theme */}
        {tab === "dashboard" && (
          <div className="space-y-5">
            {/* Show waiting-for-approval status for any submitted Plan my parking place */}
            {planRecords.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slot-reserved/40 bg-slot-reserved-bg/65 p-4 sm:p-5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                        planRecords[0]!.status === "Verified"
                          ? "bg-slot-available-bg text-slot-available"
                          : "bg-white text-slot-reserved",
                      )}
                    >
                      {planRecords[0]!.status === "Verified"
                        ? "Approved — live for drivers"
                        : "Waiting for approval"}
                    </span>
                    <span className="text-xs font-bold text-pk-ink">
                      {planRecords[0]!.placeName}
                    </span>
                  </div>
                  <p className="text-xs text-pk-muted">
                    {planRecords[0]!.floorCount} floor(s) · {planRecords[0]!.address}
                    {planRecords[0]!.status === "Waiting for approval"
                      ? " · Admin can approve this in the Admin console."
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPropertyView("plan");
                    setTab("property");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-pk-green-dark px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  Plan my parking
                </button>
              </div>
            )}

            <OwnerAnalyticsDashboard
              ownerName={ownerProfile.name}
              ownerPhone={ownerProfile.phone}
              lots={lots}
              planRecords={planRecords}
              activeLotId={activeLot.id}
              onSelectLot={(id) => {
                setActiveLotId(id);
                const match = lots.find((l) => l.id === id);
                if (match) setActiveFloor(match.floors[0] ?? "B1");
              }}
              onNavigateTab={(next) => setTab(normalizeOwnerTab(next))}
            />
          </div>
        )}

        {/* MERGED: ADD PROPERTY + PLAN MY PARKING */}
        {tab === "property" && (
          <div className="space-y-5">
            <div className="mx-auto flex w-fit items-center gap-1 rounded-full border border-pk-line bg-white p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setPropertyView("plan")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer",
                  propertyView === "plan"
                    ? "bg-pk-green-dark text-white"
                    : "text-pk-muted hover:text-pk-ink",
                )}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Plan my parking
              </button>
              <button
                type="button"
                onClick={() => setPropertyView("quick")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer",
                  propertyView === "quick"
                    ? "bg-pk-green-dark text-white"
                    : "text-pk-muted hover:text-pk-ink",
                )}
              >
                <Building2 className="h-3.5 w-3.5" />
                Quick property form
              </button>
            </div>

            {propertyView === "plan" ? (
              <div className="mx-auto max-w-4xl rounded-[2rem] border border-pk-line bg-card p-5 shadow-xs sm:p-8">
                <PlanMyParkingFlow
                  stepOffset={0}
                  totalSteps={5}
                  ownerName={ownerProfile.name}
                  ownerPhone={ownerProfile.phone}
                  editingLotId={planRecords.find((r) => r.lotId === activeLot.id)?.lotId}
                  initialDraft={(() => {
                    const match = planRecords.find((r) => r.lotId === activeLot.id) ?? planRecords[0];
                    return match ? draftFromSavedRecord(match) : undefined;
                  })()}
                  onBackFromStart={() => setTab("dashboard")}
                  onSubmitted={(record, lot) => {
                    saveCustomOwnerLot(lot);
                    setPlanRecords((prev) => [record, ...prev.filter((r) => r.lotId !== record.lotId)]);
                    setLots((prev) => [lot, ...prev.filter((l) => l.id !== lot.id)]);
                    setActiveLotId(lot.id);
                    setActiveFloor(lot.floors[0] ?? "B1");
                    setTab("dashboard");
                  }}
                />
              </div>
            ) : (
              <form
                onSubmit={handleAddProperty}
                className="mx-auto max-w-3xl rounded-3xl border border-pk-line bg-card p-6 sm:p-8 space-y-5"
              >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-pk-ink">Add parking property</h2>
                <p className="text-xs text-pk-muted">
                  Location, photos, and verification documents. Submitted lots go to Admin review.
                </p>
              </div>
              <DemoPill label="Verification" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prop-name">Property name</Label>
                <Input
                  id="prop-name"
                  value={propName}
                  onChange={(e) => setPropName(e.target.value)}
                  placeholder="e.g. Jayanagar 4th Block Deck"
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prop-area">Area / Neighbourhood</Label>
                <Input
                  id="prop-area"
                  value={propArea}
                  onChange={(e) => setPropArea(e.target.value)}
                  placeholder="e.g. Jayanagar, Bengaluru"
                  className="h-11 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prop-address">Full address &amp; landmark</Label>
              <div className="relative">
                <MapPin className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pk-green" />
                <Input
                  id="prop-address"
                  value={propAddress}
                  onChange={(e) => setPropAddress(e.target.value)}
                  placeholder="Gate entry street, nearest metro or junction"
                  className="h-11 rounded-xl pl-10"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-dashed border-pk-line bg-pk-canvas/65 p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-pk-ink">
                  <Upload className="h-4 w-4 text-pk-green" /> Lot photos
                </p>
                <ul className="mt-2 space-y-1 text-[11px] text-pk-muted">
                  {propPhotos.map((p) => (
                    <li key={p}>• {p}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setPropPhotos((p) => [...p, `bay-floor-${p.length + 1}.jpg`])}
                  className="mt-3 rounded-full border border-pk-line bg-white px-3 py-1 text-[11px] font-semibold text-pk-green-dark hover:bg-pk-pale/60"
                >
                  + Attach sample photo
                </button>
              </div>

              <div className="rounded-2xl border border-dashed border-pk-line bg-pk-canvas/65 p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-pk-ink">
                  <FileText className="h-4 w-4 text-pk-green" /> Documents
                </p>
                <ul className="mt-2 space-y-1 text-[11px] text-pk-muted">
                  {propDocs.map((d) => (
                    <li key={d}>• {d}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setPropDocs((d) => [...d, `noc-document-${d.length + 1}.pdf`])}
                  className="mt-3 rounded-full border border-pk-line bg-white px-3 py-1 text-[11px] font-semibold text-pk-green-dark hover:bg-pk-pale/60"
                >
                  + Attach sample doc
                </button>
              </div>
            </div>

              <button
                type="submit"
                className="pk-btn-gradient inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold text-white"
              >
                <ShieldCheck className="h-4 w-4" />
                Submit for verification
              </button>
              </form>
            )}
          </div>
        )}

        {/* MERGED: FLOORS & SPOTS + SPACE & CHARGES */}
        {tab === "spots" && (
          <div className="space-y-6">
            <OwnerSlotManager
              lot={activeLot}
              planRecord={planRecords.find((r) => r.lotId === activeLot.id)}
              activeFloor={activeFloor}
              onChangeFloor={setActiveFloor}
              onUpdateLot={(updatedLot) => {
                setLots((prev) => prev.map((l) => (l.id === updatedLot.id ? updatedLot : l)));
              }}
              onUpdatePlanRecord={(updatedRecord) => {
                setPlanRecords((prev) =>
                  prev.map((r) => (r.lotId === updatedRecord.lotId ? updatedRecord : r)),
                );
              }}
              onOpenPlanner={() => {
                setPropertyView("plan");
                setTab("property");
              }}
            />

            <div className="grid gap-5 lg:grid-cols-2">
            {/* Space for bikes and cars */}
            <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-pk-ink">Space for bikes and cars</h2>
                <DemoPill label="Bikes max 60%" />
              </div>

              <div className="space-y-4">
                <div>
                  <div className="mb-2 flex justify-between text-xs font-semibold">
                    <span className="text-pk-muted">Usable area</span>
                    <span>{usableArea} sq.m</span>
                  </div>
                  <Slider value={[usableArea]} min={200} max={2500} step={50} onValueChange={([v]) => setUsableArea(v ?? 900)} />
                </div>

                <div>
                  <div className="mb-2 flex justify-between text-xs font-semibold">
                    <span className="text-pk-muted">Space for bikes (up to 60%)</span>
                    <span className="text-pk-green-dark">{allocation.twoWheelerPercent}%</span>
                  </div>
                  <Slider value={[twoWheelerPct]} min={0} max={60} step={5} onValueChange={([v]) => setTwoWheelerPct(v ?? 45)} />
                </div>

                <div className="flex h-3.5 overflow-hidden rounded-full bg-pk-canvas">
                  <div className="bg-pk-green transition-all" style={{ width: `${allocation.twoWheelerPercent}%` }} />
                  <div className="bg-pk-green-dark transition-all" style={{ width: `${100 - allocation.twoWheelerPercent}%` }} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-pk-line bg-pk-canvas/65 p-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-pk-muted">
                      <Bike className="h-3.5 w-3.5 text-pk-green" /> Bike spots
                    </span>
                    <p className="mt-1 text-2xl font-bold">{allocation.twoWheelerCapacity} spots</p>
                    <p className="text-[11px] text-pk-muted">{Math.round(allocation.twoWheelerArea)} sq.m</p>
                  </div>
                  <div className="rounded-2xl border border-pk-line bg-pk-canvas/65 p-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-pk-muted">
                      <CarFront className="h-3.5 w-3.5 text-pk-green-dark" /> Car spots
                    </span>
                    <p className="mt-1 text-2xl font-bold">{allocation.fourWheelerCapacity} spots</p>
                    <p className="text-[11px] text-pk-muted">{Math.round(allocation.fourWheelerArea)} sq.m</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Parking charges & hours */}
            <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-pk-ink">Parking charges &amp; hours</h2>
                <DemoPill label="₹ prices" />
              </div>

              {(
                [
                  { label: "Bike", value: twoWheelerTariff, set: setTwoWheelerTariff, Icon: Bike },
                  { label: "Car", value: carTariff, set: setCarTariff, Icon: CarFront },
                ] as const
              ).map(({ label, value, set, Icon }) => (
                <div key={label} className="rounded-2xl border border-pk-line bg-pk-canvas/60 p-4 space-y-3">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-pk-ink">
                    <Icon className="h-4 w-4 text-pk-green" /> {label}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <Label className="text-[10px] text-pk-muted">
                        Price for first {value.baseHours} {value.baseHours === 1 ? "hour" : "hours"} (₹)
                      </Label>
                      <Input
                        type="number"
                        value={value.baseAmount}
                        onChange={(e) => set({ ...value, baseAmount: Number(e.target.value) || 0 })}
                        className="mt-1 h-9 rounded-lg text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-pk-muted">Each extra hour (₹)</Label>
                      <Input
                        type="number"
                        value={value.additionalHourAmount}
                        onChange={(e) => set({ ...value, additionalHourAmount: Number(e.target.value) || 0 })}
                        className="mt-1 h-9 rounded-lg text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-pk-muted">Most you pay in a day (₹)</Label>
                      <Input
                        type="number"
                        value={value.dailyMaximum}
                        onChange={(e) => set({ ...value, dailyMaximum: Number(e.target.value) || 0 })}
                        className="mt-1 h-9 rounded-lg text-xs font-semibold"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-pk-muted">
                    If parked for 6 hours: <strong className="text-pk-green-dark">{formatCurrency(calculateParkingCharge(6, value))}</strong>
                  </p>
                </div>
              ))}

              <div className="rounded-2xl border border-pk-line bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-pk-ink">Operating hours</p>
                    <p className="text-[11px] text-pk-muted">Toggle 24×7 or set custom window</p>
                  </div>
                  <Switch checked={is24x7} onCheckedChange={setIs24x7} />
                </div>
                {!is24x7 && (
                  <div className="grid grid-cols-2 gap-3">
                    <Input type="time" value={openTime} onChange={(e) => setOpenTime(e.target.value)} className="h-9 rounded-lg text-xs" />
                    <Input type="time" value={closeTime} onChange={(e) => setCloseTime(e.target.value)} className="h-9 rounded-lg text-xs" />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={async () => {
                  const targetId =
                    serverPlaces.find((p) => p.id === activeLot.id)?.id ??
                    serverPlaces[0]?.id;
                  if (targetId) {
                    await updatePlaceSettingsServer({
                      data: { lotId: targetId, preBookingFee, covered, hasGuard, hasCctv },
                    });
                  }
                  toast.success("Parking charges, pre-booking fee, and place options saved.");
                }}
                className="pk-btn-gradient h-10 w-full rounded-full text-xs font-semibold text-white cursor-pointer"
              >
                Save parking charges
              </button>
            </div>

            {/* Pre-booking fee, place features & Expected busy days for Spot Radar */}
            <div className="rounded-3xl border border-pk-line bg-card p-6 space-y-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-pk-ink">
                    Pre-booking fee, features &amp; busy days
                  </h2>
                  <p className="text-xs text-pk-muted">
                    These help drivers compare your place on Spot Radar and book up to 2 hours ahead.
                  </p>
                </div>
                <DemoPill label="Synced to server" />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-pk-line bg-pk-canvas/60 p-4 space-y-2">
                  <Label htmlFor="prebook-fee" className="text-xs font-bold text-pk-ink">
                    Pre-booking fee (₹)
                  </Label>
                  <Input
                    id="prebook-fee"
                    type="number"
                    min={0}
                    max={200}
                    value={preBookingFee}
                    onChange={(e) => setPreBookingFee(Math.max(0, Math.min(200, Number(e.target.value) || 0)))}
                    className="h-10 rounded-xl font-bold"
                  />
                  <p className="text-[11px] text-pk-muted">
                    Kept if the driver cancels or doesn&apos;t come. Default is ₹20.
                  </p>
                </div>

                <div className="rounded-2xl border border-pk-line bg-pk-canvas/60 p-4 space-y-3">
                  <p className="text-xs font-bold text-pk-ink">Place features</p>
                  <label className="flex items-center justify-between text-xs">
                    <span>Covered parking</span>
                    <Switch checked={covered} onCheckedChange={setCovered} />
                  </label>
                  <label className="flex items-center justify-between text-xs">
                    <span>Security guard</span>
                    <Switch checked={hasGuard} onCheckedChange={setHasGuard} />
                  </label>
                  <label className="flex items-center justify-between text-xs">
                    <span>CCTV cameras</span>
                    <Switch checked={hasCctv} onCheckedChange={setHasCctv} />
                  </label>
                </div>

                <div className="rounded-2xl border border-pk-line bg-pk-canvas/60 p-4 space-y-3">
                  <p className="text-xs font-bold text-pk-ink">Mark a day &ldquo;Expected busy&rdquo;</p>
                  <div className="flex gap-2">
                    <Input
                      type="date"
                      value={busyDateInput}
                      onChange={(e) => setBusyDateInput(e.target.value)}
                      className="h-10 rounded-xl text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const targetId =
                          serverPlaces.find((p) => p.id === activeLot.id)?.id ??
                          serverPlaces[0]?.id;
                        if (!targetId) return;
                        const res = await updatePlaceSettingsServer({
                          data: { lotId: targetId, toggleExpectedBusyDate: busyDateInput },
                        });
                        if (res.ok) {
                          setExpectedBusyDates([...res.place.expectedBusyDates]);
                          toast.success(`Updated Expected busy flag for ${busyDateInput}.`);
                        }
                      }}
                      className="shrink-0 rounded-xl bg-pk-green-dark px-3.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Toggle
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {expectedBusyDates.length === 0 ? (
                      <span className="text-[11px] text-pk-muted">No days marked busy yet.</span>
                    ) : (
                      expectedBusyDates.map((d) => (
                        <span
                          key={d}
                          className="rounded-full bg-slot-occupied-bg px-2.5 py-0.5 text-[11px] font-semibold text-slot-occupied"
                        >
                          {d} · Busy
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
            </div>
          </div>
        )}

        {/* GATE / GUARD SCAN */}
        {tab === "scan" && <OwnerScanPanel lotId={activeLot.id} />}

        {/* GATE & SENSOR STATUS */}
        {tab === "devices" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-pk-ink">Gate &amp; sensor status</h2>
                <p className="text-xs text-pk-muted">Check gates, cameras, QR readers, and spot sensors.</p>
              </div>
              <DemoPill label="Simulated telemetry" />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {devices.map((device) => (
                <div
                  key={device.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-pk-line bg-card p-4"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "grid h-10 w-10 shrink-0 place-items-center rounded-xl",
                        device.status === "Online"
                          ? "bg-slot-available-bg text-slot-available"
                          : device.status === "Warning"
                            ? "bg-slot-reserved-bg text-slot-reserved"
                            : "bg-slot-occupied-bg text-slot-occupied",
                      )}
                    >
                      <Radio className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-pk-ink">{device.label}</p>
                      <p className="text-xs text-pk-muted">
                        {device.id} · {device.location}
                      </p>
                      <p className="mt-1 text-[11px] text-pk-muted">
                        Last ping: {device.lastPing}
                        {device.battery ? ` · Battery ${device.battery}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                        device.status === "Online"
                          ? "bg-slot-available-bg text-slot-available"
                          : device.status === "Warning"
                            ? "bg-slot-reserved-bg text-slot-reserved"
                            : "bg-slot-occupied-bg text-slot-occupied",
                      )}
                    >
                      {device.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePingDevice(device.id)}
                      className="rounded-full border border-pk-line bg-white px-3 py-1 text-[10px] font-semibold text-pk-ink hover:bg-pk-pale/50"
                    >
                      Ping
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Phone-only Bottom Nav with raised center Gate Scan QR button */}
      <nav
        aria-label="Owner mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-pk-line bg-white/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-1 pt-1">
          <button
            type="button"
            onClick={() => setTab("dashboard")}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10.5px] font-semibold transition cursor-pointer",
              tab === "dashboard" ? "text-pk-green-dark" : "text-pk-muted",
            )}
          >
            <LayoutDashboard className={cn("h-5 w-5", tab === "dashboard" && "stroke-[2.4]")} />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("property")}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10.5px] font-semibold transition cursor-pointer",
              tab === "property" ? "text-pk-green-dark" : "text-pk-muted",
            )}
          >
            <MapIcon className={cn("h-5 w-5", tab === "property" && "stroke-[2.4]")} />
            <span>Add</span>
          </button>

          <div className="flex flex-col items-center -mt-6">
            <button
              type="button"
              aria-label="Gate scan"
              onClick={() => setTab("scan")}
              className={cn(
                "grid h-14 w-14 place-items-center rounded-full text-white shadow-[0_8px_20px_-4px_rgba(21,70,59,0.48)] ring-4 ring-white transition active:scale-95 cursor-pointer",
                tab === "scan"
                  ? "bg-pk-green-dark scale-[1.03]"
                  : "bg-gradient-to-br from-[#2f7d69] to-[#15463b]",
              )}
            >
              <ScanLine className="h-6 w-6" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTab("spots")}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10.5px] font-semibold transition cursor-pointer",
              tab === "spots" ? "text-pk-green-dark" : "text-pk-muted",
            )}
          >
            <Layers3 className={cn("h-5 w-5", tab === "spots" && "stroke-[2.4]")} />
            <span>Spots</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("devices")}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10.5px] font-semibold transition cursor-pointer",
              tab === "devices" ? "text-pk-green-dark" : "text-pk-muted",
            )}
          >
            <Radio className={cn("h-5 w-5", tab === "devices" && "stroke-[2.4]")} />
            <span>Gates</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
