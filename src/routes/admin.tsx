import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Radio,
  ShieldCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { DemoPill, ParkKaroLogo } from "@/components/parkkaro/parkkaro-shared";
import { loadMergedLots, updateCustomLotVerification } from "@/lib/owner-store";
import {
  DEMO_ADMIN_DISPUTES,
  DEMO_LOTS,
  DEMO_WEEKLY_ANALYTICS,
  type AdminDispute,
  type DemoLot,
  INITIAL_OWNER_DEVICES,
  type OwnerDevice,
} from "@/lib/parkkaro-data";
import { formatCurrency } from "@/lib/parking-domain";
import { cn } from "@/lib/utils";

type AdminTab = "analytics" | "properties" | "disputes" | "devices";

const ADMIN_TABS: readonly AdminTab[] = [
  "analytics",
  "properties",
  "disputes",
  "devices",
];

export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): { tab?: AdminTab } => ({
    tab:
      typeof search["tab"] === "string" && (ADMIN_TABS as readonly string[]).includes(search["tab"])
        ? (search["tab"] as AdminTab)
        : "analytics",
  }),
  head: () => ({
    meta: [{ title: "Admin Console — ParkKaro" }],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { tab: searchTab } = Route.useSearch();
  const navigate = useNavigate();
  const tab: AdminTab = searchTab ?? "analytics";
  const setTab = (nextTab: AdminTab) => {
    void navigate({ to: "/admin", search: { tab: nextTab } });
  };
  const [lots, setLots] = useState<DemoLot[]>(DEMO_LOTS);
  const [disputes, setDisputes] = useState<AdminDispute[]>(DEMO_ADMIN_DISPUTES);
  const [devices, setDevices] = useState<OwnerDevice[]>(INITIAL_OWNER_DEVICES);

  // Merge owner-submitted plans awaiting approval from sessionStorage
  useEffect(() => {
    setLots(loadMergedLots());
  }, []);

  const updateLotVerification = (id: string, status: DemoLot["verificationStatus"]) => {
    updateCustomLotVerification(id, status);
    setLots((prev) => prev.map((l) => (l.id === id ? { ...l, verificationStatus: status } : l)));
    toast.success(
      status === "Verified"
        ? "Approved! Drivers now see this layout."
        : `Property marked ${status}.`,
    );
  };

  const updateDisputeStatus = (id: string, status: AdminDispute["status"]) => {
    setDisputes((prev) => prev.map((d) => (d.id === id ? { ...d, status } : d)));
    toast.success(`Dispute ${id} moved to ${status}.`);
  };

  const resetDevice = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: "Online", lastPing: "Just now" } : d)),
    );
    toast.success(`Device ${id} reconnected.`);
  };

  return (
    <div className="min-h-screen bg-pk-canvas pb-12 text-pk-ink">
      <header className="sticky top-0 z-40 border-b border-pk-line bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/">
              <ParkKaroLogo size="sm" />
            </Link>
            <DemoPill label="Admin Console" className="hidden sm:inline-flex" />
          </div>

          <nav className="hidden items-center gap-1 rounded-full border border-pk-line bg-pk-canvas p-1 lg:flex">
            {(
              [
                { id: "analytics", label: "Analytics", icon: BarChart3 },
                { id: "properties", label: "Verify properties", icon: Building2 },
                { id: "disputes", label: "Disputes", icon: AlertTriangle },
                { id: "devices", label: "Devices", icon: Radio },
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

          <Link
            to="/"
            className="rounded-full border border-pk-line bg-white px-3.5 py-1.5 text-xs font-semibold text-pk-ink transition hover:bg-pk-pale/50"
          >
            Exit admin
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-pk-green">
              Admin Console
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-pk-ink">
              {tab === "analytics"
                ? "Platform overview"
                : tab === "properties"
                  ? "Verify properties"
                  : tab === "disputes"
                    ? "Disputes"
                    : "Devices"}
            </h1>
          </div>
        </div>

        <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
          {(
            [
              { id: "analytics", label: "Analytics" },
              { id: "properties", label: "Verify" },
              { id: "disputes", label: "Disputes" },
              { id: "devices", label: "Devices" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer",
                tab === item.id
                  ? "bg-pk-green-dark text-white"
                  : "border border-pk-line bg-white text-pk-muted",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* ANALYTICS */}
        {tab === "analytics" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { label: "Pending lots", value: String(lots.filter((l) => l.verificationStatus !== "Verified").length), icon: Building2 },
                { label: "Open disputes", value: String(disputes.filter((d) => d.status !== "Resolved").length), icon: AlertTriangle },
                { label: "Device alerts", value: String(devices.filter((d) => d.status !== "Online").length), icon: Radio },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className="rounded-3xl border border-pk-line bg-card p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-pk-muted">{kpi.label}</span>
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-pk-pale text-pk-green-dark">
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-3xl font-bold text-pk-ink">{kpi.value}</p>
                    <p className="mt-1 text-[11px] text-pk-muted">Live summary</p>
                  </div>
                );
              })}
            </div>

            <div className="rounded-3xl border border-pk-line bg-card p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-pk-ink">Weekly bookings</h2>
                  <p className="text-xs text-pk-muted">Sample city-level booking volume for UI preview.</p>
                </div>
                <DemoPill label="Sample data" />
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={DEMO_WEEKLY_ANALYTICS}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d9e6e1" />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: "#5a726d" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#5a726d" }} />
                    <ChartTooltip />
                    <Bar dataKey="bookings" fill="#1e594d" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* VERIFY PROPERTIES */}
        {tab === "properties" && (
          <div className="grid gap-4 md:grid-cols-2">
            {lots.map((lot) => (
              <div key={lot.id} className="overflow-hidden rounded-3xl border border-pk-line bg-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-pk-ink">{lot.name}</h3>
                    <p className="text-xs text-pk-muted">
                      {lot.address} · Owner: {lot.ownerName}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold",
                      lot.verificationStatus === "Verified"
                        ? "bg-slot-available-bg text-slot-available"
                        : lot.verificationStatus === "Pending review"
                          ? "bg-slot-reserved-bg text-slot-reserved"
                          : "bg-slot-occupied-bg text-slot-occupied",
                    )}
                  >
                    {lot.verificationStatus === "Pending review"
                      ? "Waiting for approval"
                      : lot.verificationStatus}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateLotVerification(lot.id, "Verified")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-pk-green-dark px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLotVerification(lot.id, "Docs requested")}
                    className="rounded-full border border-pk-line bg-white px-4 py-1.5 text-xs font-semibold text-pk-ink hover:bg-pk-canvas"
                  >
                    Request docs
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* DISPUTES */}
        {tab === "disputes" && (
          <div className="space-y-3">
            {disputes.map((d) => (
              <div
                key={d.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-pk-line bg-card p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-pk-green-dark">{d.id}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        d.status === "Resolved"
                          ? "bg-slot-available-bg text-slot-available"
                          : d.status === "Investigating"
                            ? "bg-slot-reserved-bg text-slot-reserved"
                            : "bg-slot-occupied-bg text-slot-occupied",
                      )}
                    >
                      {d.status}
                    </span>
                    <span className="text-[11px] text-pk-muted">{d.createdAt}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-pk-ink">{d.issue}</p>
                  <p className="mt-0.5 text-xs text-pk-muted">
                    {d.lotName} · Booking {d.bookingId} · Claim: {formatCurrency(d.amount)}
                  </p>
                </div>

                <div className="flex shrink-0 gap-2">
                  {d.status !== "Investigating" && d.status !== "Resolved" && (
                    <button
                      type="button"
                      onClick={() => updateDisputeStatus(d.id, "Investigating")}
                      className="rounded-full border border-pk-line bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-pk-canvas"
                    >
                      Investigate
                    </button>
                  )}
                  {d.status !== "Resolved" && (
                    <button
                      type="button"
                      onClick={() => updateDisputeStatus(d.id, "Resolved")}
                      className="inline-flex items-center gap-1 rounded-full bg-pk-green-dark px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* DEVICES */}
        {tab === "devices" && (
          <div className="grid gap-3 md:grid-cols-2">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-pk-line bg-card p-4"
              >
                <div>
                  <p className="text-sm font-bold text-pk-ink">{d.label}</p>
                  <p className="text-xs text-pk-muted">
                    {d.id} · {d.type === "Bay Sensor" ? "Spot Sensor" : d.type} · {d.location}
                  </p>
                  <p className="mt-1 text-[11px] text-pk-muted">Last ping: {d.lastPing}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                      d.status === "Online"
                        ? "bg-slot-available-bg text-slot-available"
                        : d.status === "Warning"
                          ? "bg-slot-reserved-bg text-slot-reserved"
                          : "bg-slot-occupied-bg text-slot-occupied",
                    )}
                  >
                    {d.status}
                  </span>
                  {d.status !== "Online" && (
                    <button
                      type="button"
                      onClick={() => resetDevice(d.id)}
                      className="rounded-full bg-pk-green-dark px-3 py-1 text-[10px] font-semibold text-white"
                    >
                      Reconnect
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
