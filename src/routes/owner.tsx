import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Bike,
  Building2,
  CarFront,
  CheckCircle2,
  Clock3,
  FileText,
  IndianRupee,
  Layers3,
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  Plus,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import {
  DemoPill,
  FloorSlotGrid,
  ParkKaroLogo,
  SlotLegend,
  SLOT_STATUS_META,
} from "@/components/parkkaro/parkkaro-shared";
import {
  draftFromSavedRecord,
  PlanMyParkingFlow,
} from "@/components/parkkaro/plan-my-parking";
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
  countSlots,
  DEMO_LOTS,
  DEMO_WEEKLY_ANALYTICS,
  type DemoLot,
  type DemoSlot,
  type FloorCode,
  INITIAL_OWNER_DEVICES,
  type OwnerDevice,
  type SlotVisualStatus,
} from "@/lib/parkkaro-data";
import {
  calculateParkingCharge,
  calculateVehicleAllocation,
  DEFAULT_TARIFFS,
  formatCurrency,
  type Tariff,
} from "@/lib/parking-domain";
import { cn } from "@/lib/utils";

type OwnerTab = "dashboard" | "planner" | "property" | "bays" | "pricing" | "devices";

const OWNER_TABS: readonly OwnerTab[] = [
  "dashboard",
  "planner",
  "property",
  "bays",
  "pricing",
  "devices",
];

export const Route = createFileRoute("/owner")({
  validateSearch: (search: Record<string, unknown>): { tab?: OwnerTab } => ({
    tab:
      typeof search["tab"] === "string" && (OWNER_TABS as readonly string[]).includes(search["tab"])
        ? (search["tab"] as OwnerTab)
        : "dashboard",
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
  const [selectedBayId, setSelectedBayId] = useState<string | null>(null);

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

  const activeLot = lots.find((l) => l.id === activeLotId) ?? lots[0]!;
  const effectiveFloor = activeLot.floors.includes(activeFloor) ? activeFloor : activeLot.floors[0]!;
  const floorSlots = useMemo(
    () => activeLot.slots.filter((s) => s.floor === effectiveFloor),
    [activeLot.slots, effectiveFloor],
  );
  const counts = useMemo(() => countSlots(activeLot.slots), [activeLot.slots]);
  const occupancyPct = counts.total > 0 ? Math.round(((counts.occupied + counts.reserved) / counts.total) * 100) : 0;
  const allocation = useMemo(
    () => calculateVehicleAllocation(usableArea, twoWheelerPct),
    [usableArea, twoWheelerPct],
  );

  const selectedBay: DemoSlot | null = floorSlots.find((s) => s.id === selectedBayId) ?? floorSlots[0] ?? null;
  const weeklyTotal = DEMO_WEEKLY_ANALYTICS.reduce((acc, row) => acc + row.revenue, 0);
  const weeklyBookings = DEMO_WEEKLY_ANALYTICS.reduce((acc, row) => acc + row.bookings, 0);

  const updateBayStatus = (bayId: string, status: SlotVisualStatus) => {
    setLots((prev) =>
      prev.map((lot) =>
        lot.id !== activeLot.id
          ? lot
          : {
              ...lot,
              slots: lot.slots.map((s) => (s.id === bayId ? { ...s, status } : s)),
            },
      ),
    );
    toast.success(`Parking spot updated to ${SLOT_STATUS_META[status].label}.`);
  };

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
    setTab("bays");
  };

  const handlePingDevice = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: "Online", lastPing: "Just now" } : d)),
    );
    toast.success(`Device ${id} responded online.`);
  };

  return (
    <div className="min-h-screen bg-pk-canvas pb-20 text-pk-ink md:pb-10">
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
                { id: "planner", label: "Plan my parking", icon: MapIcon },
                { id: "property", label: "Add property", icon: Building2 },
                { id: "bays", label: "Floors & spots", icon: Layers3 },
                { id: "pricing", label: "Space & charges", icon: SlidersHorizontal },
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
                  setSelectedBayId(null);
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

        {/* Mobile/tablet tab strip */}
        <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
          {(
            [
              { id: "dashboard", label: "Dashboard" },
              { id: "planner", label: "Plan parking" },
              { id: "property", label: "Add property" },
              { id: "bays", label: "Spots" },
              { id: "pricing", label: "Charges" },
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

        {/* DASHBOARD */}
        {tab === "dashboard" && (
          <div className="space-y-6">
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
                  onClick={() => setTab("planner")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-pk-green-dark px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  Plan my parking
                </button>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Spots filled", value: `${occupancyPct}%`, sub: `${counts.occupied + counts.reserved}/${counts.total} spots in use`, icon: Layers3 },
                { label: "Weekly bookings", value: String(weeklyBookings), sub: "Past 7 days", icon: Clock3 },
                { label: "Weekly earnings", value: formatCurrency(weeklyTotal), sub: "From parking charges", icon: IndianRupee },
                { label: "Free spots right now", value: String(counts.available), sub: `${counts.blocked} not in use`, icon: CheckCircle2 },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="rounded-3xl border border-pk-line bg-card p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-pk-muted">{stat.label}</span>
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-pk-pale text-pk-green-dark">
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-3xl font-bold tracking-tight text-pk-ink">{stat.value}</p>
                    <p className="mt-1 text-[11px] text-pk-muted">{stat.sub}</p>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
              <div className="rounded-3xl border border-pk-line bg-card p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-pk-ink">Weekly ₹ revenue</h2>
                    <p className="text-xs text-pk-muted">Illustrative trend for your selected lot.</p>
                  </div>
                  <DemoPill label="Sample chart" />
                </div>
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={DEMO_WEEKLY_ANALYTICS}>
                      <defs>
                        <linearGradient id="pkOwnerRev" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2f7d69" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#2f7d69" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#d9e6e1" />
                      <XAxis dataKey="day" tick={{ fontSize: 12, fill: "#5a726d" }} />
                      <YAxis tick={{ fontSize: 12, fill: "#5a726d" }} tickFormatter={(v) => `₹${v}`} />
                      <ChartTooltip formatter={(v: number) => [formatCurrency(v), "Revenue"]} />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke="#1e594d"
                        strokeWidth={2.5}
                        fill="url(#pkOwnerRev)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-3xl border border-pk-line bg-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-pk-ink">Quick actions</h2>
                  <DemoPill
                    label={
                      activeLot.verificationStatus === "Pending review"
                        ? "Waiting for approval"
                        : activeLot.verificationStatus
                    }
                  />
                </div>
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setTab("planner")}
                    className="flex w-full items-center justify-between rounded-2xl border border-pk-green/35 bg-pk-pale/55 p-3.5 text-left text-xs font-semibold text-pk-green-dark hover:border-pk-green cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <MapIcon className="h-4 w-4 text-pk-green-dark" /> Plan my parking
                    </span>
                    <span className="text-pk-green-dark">Top 3 layouts</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("bays")}
                    className="flex w-full items-center justify-between rounded-2xl border border-pk-line bg-pk-canvas/70 p-3.5 text-left text-xs font-semibold hover:border-pk-green"
                  >
                    <span className="flex items-center gap-2.5">
                      <Ban className="h-4 w-4 text-slot-blocked" /> Mark spots not in use
                    </span>
                    <span className="text-pk-muted">{counts.blocked} off</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("pricing")}
                    className="flex w-full items-center justify-between rounded-2xl border border-pk-line bg-pk-canvas/70 p-3.5 text-left text-xs font-semibold hover:border-pk-green"
                  >
                    <span className="flex items-center gap-2.5">
                      <SlidersHorizontal className="h-4 w-4 text-pk-green" /> Space for bikes and cars
                    </span>
                    <span className="text-pk-green-dark">{allocation.twoWheelerPercent}% bikes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("property")}
                    className="flex w-full items-center justify-between rounded-2xl border border-pk-line bg-pk-canvas/70 p-3.5 text-left text-xs font-semibold hover:border-pk-green"
                  >
                    <span className="flex items-center gap-2.5">
                      <Plus className="h-4 w-4 text-pk-green" /> Add another property
                    </span>
                    <span className="text-pk-muted">Docs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("devices")}
                    className="flex w-full items-center justify-between rounded-2xl border border-pk-line bg-pk-canvas/70 p-3.5 text-left text-xs font-semibold hover:border-pk-green"
                  >
                    <span className="flex items-center gap-2.5">
                      <Radio className="h-4 w-4 text-slot-reserved" /> Gate &amp; sensors
                    </span>
                    <span className="text-slot-reserved">
                      {devices.filter((d) => d.status !== "Online").length} alerts
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PLAN MY PARKING (reopen from dashboard) */}
        {tab === "planner" && (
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
        )}

        {/* ADD PROPERTY */}
        {tab === "property" && (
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

        {/* MANAGE FLOORS, ZONES, NUMBERED BAYS & BLOCKED SLOTS */}
        {tab === "bays" && (
          <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
            <div className="rounded-3xl border border-pk-line bg-card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-pk-ink">Floors and parking spots</h2>
                  <p className="text-xs text-pk-muted">Tap any spot to change if it is free, taken, booked, or not in use.</p>
                </div>
                <div className="flex gap-1.5">
                  {activeLot.floors.map((floor) => (
                    <button
                      key={floor}
                      type="button"
                      onClick={() => {
                        setActiveFloor(floor);
                        setSelectedBayId(null);
                      }}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                        effectiveFloor === floor
                          ? "bg-pk-green-dark text-white"
                          : "border border-pk-line bg-pk-canvas text-pk-muted",
                      )}
                    >
                      {floor}
                    </button>
                  ))}
                </div>
              </div>

              <FloorSlotGrid
                slots={floorSlots}
                selectedSlotId={selectedBay?.id}
                allowNonAvailableClick
                onSelectSlot={(slot) => setSelectedBayId(slot.id)}
              />

              <div className="mt-5 border-t border-pk-line pt-4">
                <SlotLegend compact />
              </div>
            </div>

            {selectedBay && (
              <div className="h-fit rounded-3xl border border-pk-line bg-card p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-pk-muted">
                      Selected spot
                    </p>
                    <h3 className="text-xl font-bold text-pk-ink">{selectedBay.bayNumber}</h3>
                    <p className="text-xs text-pk-muted">
                      {selectedBay.zone} · Sensor {selectedBay.sensorId}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                      SLOT_STATUS_META[selectedBay.status].badgeClass,
                    )}
                  >
                    {SLOT_STATUS_META[selectedBay.status].label}
                  </span>
                </div>

                <div className="space-y-2 border-t border-pk-line pt-4">
                  <p className="text-xs font-semibold text-pk-ink">Change spot status</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["available", "occupied", "reserved", "blocked"] as SlotVisualStatus[]).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => updateBayStatus(selectedBay.id, status)}
                        className={cn(
                          "rounded-xl border px-3 py-2 text-xs font-semibold transition",
                          selectedBay.status === status
                            ? SLOT_STATUS_META[status].badgeClass + " ring-2 ring-pk-green-dark/30"
                            : "border-pk-line bg-pk-canvas text-pk-ink hover:bg-white",
                        )}
                      >
                        {SLOT_STATUS_META[status].label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ALLOCATION (MAX 60% 2W), SLAB TARIFFS, DAILY CAP & HOURS */}
        {tab === "pricing" && (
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
                onClick={() => toast.success("Parking charges and hours saved.")}
                className="pk-btn-gradient h-10 w-full rounded-full text-xs font-semibold text-white"
              >
                Save parking charges
              </button>
            </div>
          </div>
        )}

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
    </div>
  );
}
