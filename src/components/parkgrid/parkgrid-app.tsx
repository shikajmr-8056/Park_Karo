import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bike,
  Building2,
  CalendarDays,
  CarFront,
  ChartColumnIncreasing,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  Clock3,
  CreditCard,
  Download,
  FileText,
  Filter,
  Gauge,
  LayoutDashboard,
  Layers3,
  Lightbulb,
  MapPin,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  ParkingCircle,
  Plus,
  Radio,
  Search,
  Settings2,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  TicketCheck,
  Users,
  Wifi,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  calculateParkingCharge,
  calculateVehicleAllocation,
  createDemoBays,
  DEFAULT_TARIFFS,
  formatCurrency,
  type BayStatus,
  type ParkingBay,
  type Tariff,
  type VehicleCategory,
} from "@/lib/parking-domain";

import { DriverApp } from "./driver-app";

type Role = "operator" | "admin" | "driver";
type OperatorSection =
  | "Overview"
  | "Live Parking"
  | "Parking Layout"
  | "Reservations"
  | "Vehicle Management"
  | "Pricing & Tariffs"
  | "Revenue Analytics"
  | "Hardware Monitoring"
  | "Facility Settings";
type AdminSection = "Overview" | "Facilities" | "Operators" | "Analytics" | "Users" | "System Alerts";
type ReservationStatus = "Confirmed" | "In progress" | "Arrived" | "Cancelled";

interface Reservation {
  id: string;
  driver: string;
  plate: string;
  category: VehicleCategory;
  bay: string;
  arrival: string;
  duration: string;
  amount: number;
  status: ReservationStatus;
}

const operatorNav: { label: OperatorSection; icon: LucideIcon }[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Live Parking", icon: ParkingCircle },
  { label: "Parking Layout", icon: Layers3 },
  { label: "Reservations", icon: TicketCheck },
  { label: "Vehicle Management", icon: CarFront },
  { label: "Pricing & Tariffs", icon: CreditCard },
  { label: "Revenue Analytics", icon: ChartColumnIncreasing },
  { label: "Hardware Monitoring", icon: Radio },
  { label: "Facility Settings", icon: Settings2 },
];

const adminNav: { label: AdminSection; icon: LucideIcon }[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Facilities", icon: Building2 },
  { label: "Operators", icon: Users },
  { label: "Analytics", icon: ChartColumnIncreasing },
  { label: "Users", icon: Users },
  { label: "System Alerts", icon: Signal },
];

const initialReservations: Reservation[] = [
  { id: "PG-2841", driver: "Ananya Rao", plate: "KA 03 MN 4821", category: "four-wheeler", bay: "B1-014", arrival: "09:15 AM", duration: "3 hrs", amount: 90, status: "In progress" },
  { id: "PG-2840", driver: "Dev Mehta", plate: "KA 05 AB 1183", category: "two-wheeler", bay: "B2-006", arrival: "09:42 AM", duration: "2 hrs", amount: 35, status: "Confirmed" },
  { id: "PG-2839", driver: "Sarah Thomas", plate: "KA 01 CD 9054", category: "four-wheeler", bay: "B3-019", arrival: "10:05 AM", duration: "4 hrs", amount: 115, status: "Confirmed" },
  { id: "PG-2838", driver: "Kabir Khanna", plate: "KA 02 EF 2760", category: "four-wheeler", bay: "B1-009", arrival: "08:30 AM", duration: "5 hrs", amount: 140, status: "Arrived" },
  { id: "PG-2837", driver: "Nisha Patel", plate: "KA 04 GH 3208", category: "two-wheeler", bay: "B2-011", arrival: "11:10 AM", duration: "2 hrs", amount: 35, status: "Cancelled" },
];

const occupancyTrend = [
  { time: "6 AM", occupancy: 19, lastWeek: 16 },
  { time: "8 AM", occupancy: 31, lastWeek: 26 },
  { time: "10 AM", occupancy: 56, lastWeek: 49 },
  { time: "12 PM", occupancy: 77, lastWeek: 69 },
  { time: "2 PM", occupancy: 83, lastWeek: 76 },
  { time: "4 PM", occupancy: 71, lastWeek: 67 },
  { time: "6 PM", occupancy: 59, lastWeek: 54 },
  { time: "8 PM", occupancy: 38, lastWeek: 34 },
];

const weeklyRevenue = [
  { day: "Mon", revenue: 48200, bookings: 390 },
  { day: "Tue", revenue: 53100, bookings: 420 },
  { day: "Wed", revenue: 49800, bookings: 406 },
  { day: "Thu", revenue: 61200, bookings: 488 },
  { day: "Fri", revenue: 75800, bookings: 612 },
  { day: "Sat", revenue: 92400, bookings: 740 },
  { day: "Sun", revenue: 84260, bookings: 682 },
];

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const contents = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function statusLabel(status: BayStatus) {
  const labels: Record<BayStatus, string> = {
    available: "Available",
    occupied: "Occupied",
    reserved: "Reserved",
    held: "Temporarily held",
    offline: "Unavailable",
  };
  return labels[status];
}

function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="section-heading">
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="section-title">{title}</h1>
        <p className="section-description">{description}</p>
      </div>
      {action ? <div className="section-action">{action}</div> : null}
    </div>
  );
}

function MetricCard({
  title,
  value,
  change,
  icon: Icon,
  tone = "primary",
  detail,
}: {
  title: string;
  value: string;
  change?: string;
  icon: LucideIcon;
  tone?: "primary" | "available" | "occupied" | "reserved" | "amber";
  detail?: string;
}) {
  return (
    <article className="metric-card app-card">
      <div className="metric-topline">
        <span className={`metric-icon tone-${tone}`}><Icon aria-hidden="true" /></span>
        {change ? <span className="metric-change"><ArrowUpRight aria-hidden="true" />{change}</span> : null}
      </div>
      <p className="metric-label">{title}</p>
      <p className="metric-value">{value}</p>
      {detail ? <p className="metric-detail">{detail}</p> : null}
    </article>
  );
}

function StatusPill({ status }: { status: ReservationStatus }) {
  const tone = status.toLowerCase().replaceAll(" ", "-");
  return <span className={`status-pill status-pill-${tone}`}><span className="status-pill-dot" />{status}</span>;
}

function RoleSwitcher({ role, onChange }: { role: Role; onChange: (role: Role) => void }) {
  return (
    <div className="role-switcher" role="group" aria-label="Choose a ParkGrid demo experience">
      {(["admin", "operator", "driver"] as const).map((nextRole) => (
        <button
          key={nextRole}
          type="button"
          className={`role-switcher-option ${role === nextRole ? "is-active" : ""}`}
          aria-pressed={role === nextRole}
          onClick={() => onChange(nextRole)}
        >
          {nextRole.charAt(0).toUpperCase() + nextRole.slice(1)}
        </button>
      ))}
    </div>
  );
}

export function ParkGridApp() {
  const [role, setRole] = useState<Role>("operator");
  const [operatorSection, setOperatorSection] = useState<OperatorSection>("Overview");
  const [adminSection, setAdminSection] = useState<AdminSection>("Overview");
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unread, setUnread] = useState(3);
  const [toast, setToast] = useState("");
  const [bays, setBays] = useState(createDemoBays);
  const [reservations, setReservations] = useState(initialReservations);
  const [allocationPercent, setAllocationPercent] = useState(42);
  const [tariffs, setTariffs] = useState<Record<VehicleCategory, Tariff>>(DEFAULT_TARIFFS);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const changeRole = (nextRole: Role) => {
    setRole(nextRole);
    setOperatorSection("Overview");
    setAdminSection("Overview");
  };

  const updateBay = (id: string, status: BayStatus) => {
    setBays((current) => current.map((bay) => bay.id === id ? { ...bay, status } : bay));
  };

  const notify = (message: string) => setToast(message);

  if (role === "driver") {
    return (
      <>
        <DriverApp role={role} onRoleChange={changeRole} onNotify={notify} />
        {toast ? <div className="toast-message" role="status">{toast}</div> : null}
      </>
    );
  }

  const nav = role === "admin" ? adminNav : operatorNav;
  const activeSection = role === "admin" ? adminSection : operatorSection;
  const setActiveSection = (value: string) => {
    if (role === "admin") setAdminSection(value as AdminSection);
    else setOperatorSection(value as OperatorSection);
    setMoreOpen(false);
  };

  return (
    <div className={`parkgrid-shell ${collapsed ? "is-collapsed" : ""}`}>
      <aside className="parkgrid-sidebar">
        <div className="sidebar-brand-row">
          <a className="brand-lockup" href="/" aria-label="ParkGrid home">
            <span className="brand-grid-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            {!collapsed ? <span className="brand-wordmark">park<span>grid</span></span> : null}
          </a>
          <button className="sidebar-close-mobile icon-quiet" type="button" aria-label="Close navigation" onClick={() => setCollapsed(true)}><X /></button>
        </div>

        <div className="workspace-select-wrap">
          {!collapsed ? <span className="sidebar-caption">WORKSPACE</span> : null}
          <Select defaultValue="meridian">
            <SelectTrigger className="workspace-select" aria-label="Choose facility">
              <span className="facility-avatar"><Building2 aria-hidden="true" /></span>
              {!collapsed ? <span className="facility-select-label"><span>Meridian Square</span><small>Bengaluru, India</small></span> : null}
              {!collapsed ? <ChevronDown className="facility-chevron" aria-hidden="true" /> : null}
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="meridian">Meridian Square</SelectItem>
              <SelectItem value="northstar">Northstar Galleria</SelectItem>
              <SelectItem value="lakeview">Lakeview Business Park</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="sidebar-nav-scroll">
          {!collapsed ? <span className="sidebar-caption nav-caption">{role === "admin" ? "NETWORK" : "FACILITY"}</span> : null}
          <nav className="sidebar-nav" aria-label={`${role} navigation`}>
            {nav.map(({ label, icon: Icon }) => {
              const active = activeSection === label;
              return (
                <button
                  key={label}
                  type="button"
                  className={`sidebar-nav-item ${active ? "is-active" : ""}`}
                  title={collapsed ? label : undefined}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveSection(label)}
                >
                  <Icon aria-hidden="true" />
                  {!collapsed ? <span>{label}</span> : null}
                  {label === "System Alerts" && !collapsed ? <span className="sidebar-count">3</span> : null}
                </button>
              );
            })}
          </nav>
        </div>

        {!collapsed ? (
          <div className="sidebar-bottom">
            <div className="sidebar-support-card">
              <span className="support-icon"><CircleHelp aria-hidden="true" /></span>
              <div><strong>Need a hand?</strong><small>Explore the operator guide</small></div>
              <ArrowRight aria-hidden="true" />
            </div>
            <div className="sidebar-profile">
              <span className="profile-avatar">AM</span>
              <span className="profile-copy"><strong>Alex Morgan</strong><small>{role === "admin" ? "Network admin" : "Facility operator"}</small></span>
              <MoreHorizontal aria-hidden="true" />
            </div>
          </div>
        ) : (
          <div className="collapsed-profile"><span className="profile-avatar">AM</span></div>
        )}
      </aside>

      <div className="parkgrid-main">
        <header className="parkgrid-topbar">
          <div className="topbar-left">
            <Button className="collapse-trigger" variant="ghost" size="icon" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed((value) => !value)}>
              <PanelLeftClose aria-hidden="true" />
            </Button>
            <div className="breadcrumbs"><span>{role === "admin" ? "Network" : "Meridian Square"}</span><span className="breadcrumb-slash">/</span><strong>{activeSection}</strong></div>
          </div>
          <div className="topbar-right">
            <div className="demo-chip"><span />DEMO DATA</div>
            <div className="live-indicator"><span className="live-indicator-dot" />Live updates</div>
            <RoleSwitcher role={role} onChange={changeRole} />
            <button type="button" className="notification-button" aria-label={`Notifications, ${unread} unread`} onClick={() => setNotificationsOpen(true)}>
              <Bell aria-hidden="true" />{unread > 0 ? <span className="notification-count">{unread}</span> : null}
            </button>
            <button type="button" className="topbar-user" aria-label="Account menu"><span className="profile-avatar">AM</span><ChevronDown aria-hidden="true" /></button>
          </div>
        </header>

        <main className="parkgrid-content">
          {role === "admin" ? (
            <AdminWorkspace section={adminSection} onNavigate={setActiveSection} onNotify={notify} />
          ) : (
            <OperatorWorkspace
              section={operatorSection}
              bays={bays}
              reservations={reservations}
              onUpdateBay={updateBay}
              onReservationsChange={setReservations}
              onNavigate={setActiveSection}
              onNotify={notify}
              allocationPercent={allocationPercent}
              onAllocationChange={setAllocationPercent}
              tariffs={tariffs}
              onTariffsChange={setTariffs}
            />
          )}
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        {[...nav.slice(0, 3)].map(({ label, icon: Icon }) => (
          <button key={label} type="button" className={activeSection === label ? "is-active" : ""} onClick={() => setActiveSection(label)}>
            <Icon aria-hidden="true" /><span>{label === "Overview" ? "Home" : label === "Live Parking" ? "Live" : label === "Facilities" ? "Sites" : label === "Operators" ? "Team" : "Layout"}</span>
          </button>
        ))}
        <button type="button" onClick={() => setMoreOpen(true)}><Menu aria-hidden="true" /><span>More</span></button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent className="mobile-more-dialog">
          <DialogHeader><DialogTitle>Workspace</DialogTitle><DialogDescription>Jump to a ParkGrid section.</DialogDescription></DialogHeader>
          <div className="mobile-more-list">
            {nav.map(({ label, icon: Icon }) => (
              <button key={label} type="button" className="mobile-more-item" onClick={() => setActiveSection(label)}><Icon aria-hidden="true" /><span>{label}</span><ArrowRight aria-hidden="true" /></button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={notificationsOpen} onOpenChange={setNotificationsOpen}>
        <DialogContent className="notifications-dialog">
          <DialogHeader>
            <div className="dialog-title-line"><span className="dialog-icon"><Bell aria-hidden="true" /></span><div><DialogTitle>Notifications</DialogTitle><DialogDescription>Facility activity and system updates.</DialogDescription></div></div>
          </DialogHeader>
          <div className="notification-list">
            <article className="notification-row"><span className="notification-symbol tone-amber"><AlertTriangle aria-hidden="true" /></span><div><strong>Sensor needs attention</strong><p>Bay B2-021 has missed its last heartbeat.</p><small>8 minutes ago · Hardware</small></div></article>
            <article className="notification-row"><span className="notification-symbol tone-available"><TicketCheck aria-hidden="true" /></span><div><strong>Reservation confirmed</strong><p>PG-2841 is checked in at B1-014.</p><small>24 minutes ago · Reservations</small></div></article>
            <article className="notification-row"><span className="notification-symbol tone-primary"><CreditCard aria-hidden="true" /></span><div><strong>Daily target reached</strong><p>Revenue is 12% ahead of this time last Sunday.</p><small>46 minutes ago · Revenue</small></div></article>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => { setUnread(0); notify("All notifications marked as read."); }}>Mark all as read</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {toast ? <div className="toast-message" role="status">{toast}<button type="button" aria-label="Dismiss message" onClick={() => setToast("")}><X aria-hidden="true" /></button></div> : null}
    </div>
  );
}

function OperatorWorkspace({
  section,
  bays,
  reservations,
  onUpdateBay,
  onReservationsChange,
  onNavigate,
  onNotify,
  allocationPercent,
  onAllocationChange,
  tariffs,
  onTariffsChange,
}: {
  section: OperatorSection;
  bays: ParkingBay[];
  reservations: Reservation[];
  onUpdateBay: (id: string, status: BayStatus) => void;
  onReservationsChange: React.Dispatch<React.SetStateAction<Reservation[]>>;
  onNavigate: (section: string) => void;
  onNotify: (message: string) => void;
  allocationPercent: number;
  onAllocationChange: (value: number) => void;
  tariffs: Record<VehicleCategory, Tariff>;
  onTariffsChange: React.Dispatch<React.SetStateAction<Record<VehicleCategory, Tariff>>>;
}) {
  const [allocationArea, setAllocationArea] = useState(8600);

  switch (section) {
    case "Live Parking":
    case "Parking Layout":
      return <ParkingManagement section={section} bays={bays} onUpdateBay={onUpdateBay} onNotify={onNotify} />;
    case "Reservations":
      return <ReservationsWorkspace bays={bays} reservations={reservations} onUpdateBay={onUpdateBay} onReservationsChange={onReservationsChange} onNotify={onNotify} />;
    case "Vehicle Management":
      return <VehicleManagement percent={allocationPercent} onPercentChange={onAllocationChange} usableArea={allocationArea} onAreaChange={setAllocationArea} onNotify={onNotify} tariffs={tariffs} />;
    case "Pricing & Tariffs":
      return <PricingWorkspace tariffs={tariffs} onChange={onTariffsChange} onNotify={onNotify} />;
    case "Revenue Analytics":
      return <AnalyticsWorkspace />;
    case "Hardware Monitoring":
      return <HardwareWorkspace onNotify={onNotify} />;
    case "Facility Settings":
      return <FacilitySettings onNotify={onNotify} />;
    default:
      return <OperatorOverview bays={bays} reservations={reservations} onNavigate={onNavigate} />;
  }
}

function OperatorOverview({ bays, reservations, onNavigate }: { bays: ParkingBay[]; reservations: Reservation[]; onNavigate: (section: string) => void }) {
  const liveCounts = useMemo(() => bays.reduce((counts, bay) => {
    counts[bay.status] += 1;
    return counts;
  }, { available: 0, occupied: 0, reserved: 0, held: 0, offline: 0 }), [bays]);

  return (
    <div className="dashboard-stack">
      <SectionHeading
        eyebrow="FACILITY OVERVIEW"
        title="Good morning, team"
        description="Here’s what’s happening at Meridian Square today."
        action={<Button variant="outline" onClick={() => onNavigate("Live Parking")}><Activity aria-hidden="true" />View live floor</Button>}
      />
      <div className="metrics-grid metrics-grid-four">
        <MetricCard title="Total parking spaces" value="1,248" change="4.8%" icon={ParkingCircle} detail="Across 3 connected floors" />
        <MetricCard title="Available now" value="286" icon={CheckCircle2} tone="available" detail="Spaces ready for drivers" />
        <MetricCard title="Occupied & reserved" value="962" change="8.2%" icon={CarFront} tone="occupied" detail="77.1% current utilization" />
        <MetricCard title="Revenue today" value="₹84,260" change="12.4%" icon={CreditCard} tone="reserved" detail="682 paid sessions" />
      </div>

      <div className="dashboard-grid dashboard-grid-main">
        <section className="app-card chart-card">
          <div className="card-heading-row"><div><p className="card-kicker">LIVE MONITORING</p><h2 className="card-title">Occupancy throughout the day</h2></div><span className="chart-note"><span className="legend-dot dot-blue" />Today <span className="legend-dot dot-muted" />Last Sunday</span></div>
          <div className="chart-wrap chart-wrap-tall">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={occupancyTrend} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                <defs><linearGradient id="occupancyFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.17} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" />
                <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} dy={9} />
                <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} />
                <ChartTooltip formatter={(value) => [`${value}%`, "Occupancy"]} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} />
                <Area type="monotone" dataKey="occupancy" stroke="var(--primary)" strokeWidth={2.5} fill="url(#occupancyFill)" activeDot={{ r: 4 }} />
                <Area type="monotone" dataKey="lastWeek" stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="5 5" fill="transparent" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-footer"><span><strong>77.1%</strong> average occupancy</span><span className="positive-inline"><ArrowUpRight aria-hidden="true" />8.2% vs. last Sunday</span></div>
        </section>

        <section className="app-card floor-occupancy-card">
          <div className="card-heading-row"><div><p className="card-kicker">BY FLOOR</p><h2 className="card-title">Space utilization</h2></div><button className="text-action" type="button" onClick={() => onNavigate("Parking Layout")}>View layout <ArrowRight aria-hidden="true" /></button></div>
          <div className="floor-list">
            {[
              { floor: "B1", label: "Retail & main entrance", occupied: 81, free: 74 },
              { floor: "B2", label: "Covered parking", occupied: 74, free: 96 },
              { floor: "B3", label: "Extended parking", occupied: 66, free: 116 },
            ].map((floor) => (
              <button type="button" className="floor-row" key={floor.floor} onClick={() => onNavigate("Parking Layout")}>
                <span className="floor-name-badge">{floor.floor}</span>
                <span className="floor-row-copy"><span><strong>{floor.label}</strong><small>{floor.free} spaces available</small></span><b>{floor.occupied}%</b><span className="progress-track"><i style={{ width: `${floor.occupied}%` }} /></span></span>
              </button>
            ))}
          </div>
          <div className="mini-status-summary">
            <span><i className="status-swatch swatch-available" />{liveCounts.available} available</span>
            <span><i className="status-swatch swatch-reserved" />{liveCounts.reserved} reserved</span>
            <span><i className="status-swatch swatch-offline" />{liveCounts.offline} offline</span>
          </div>
        </section>

        <section className="app-card chart-card">
          <div className="card-heading-row"><div><p className="card-kicker">REVENUE</p><h2 className="card-title">Daily collections</h2></div><span className="period-badge">Last 7 days <ChevronDown aria-hidden="true" /></span></div>
          <div className="chart-wrap chart-wrap-medium">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyRevenue} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} />
                <ChartTooltip formatter={(value) => [formatCurrency(Number(value)), "Collected"]} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} />
                <Bar dataKey="revenue" fill="var(--primary)" radius={[5, 5, 0, 0]} maxBarSize={34} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-footer"><span>Weekly total <strong>₹4,64,760</strong></span><span className="positive-inline"><ArrowUpRight aria-hidden="true" />10.6% this week</span></div>
        </section>

        <section className="app-card vehicle-mix-card">
          <div className="card-heading-row"><div><p className="card-kicker">VEHICLE MIX</p><h2 className="card-title">Arrivals by category</h2></div><span className="subtle-icon"><MoreHorizontal aria-hidden="true" /></span></div>
          <div className="vehicle-chart-layout">
            <div className="vehicle-donut-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={[{ name: "Four-wheelers", value: 71 }, { name: "Two-wheelers", value: 29 }]} dataKey="value" innerRadius="68%" outerRadius="94%" paddingAngle={4} stroke="none"><Cell fill="var(--primary)" /><Cell fill="var(--available)" /></Pie><ChartTooltip formatter={(value) => [`${value}%`, "Share"]} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} /></PieChart>
              </ResponsiveContainer>
              <div className="donut-center"><strong>682</strong><small>sessions</small></div>
            </div>
            <div className="vehicle-legend"><div><span className="legend-dot dot-blue" /><span>Four-wheelers<small>484 sessions</small></span><strong>71%</strong></div><div><span className="legend-dot dot-green" /><span>Two-wheelers<small>198 sessions</small></span><strong>29%</strong></div><Button variant="outline" size="sm" onClick={() => onNavigate("Vehicle Management")}>Manage allocation <ArrowRight aria-hidden="true" /></Button></div>
          </div>
        </section>
      </div>

      <section className="app-card bookings-card">
        <div className="card-heading-row"><div><p className="card-kicker">ACTIVITY</p><h2 className="card-title">Recent reservations</h2></div><button type="button" className="text-action" onClick={() => onNavigate("Reservations")}>All reservations <ArrowRight aria-hidden="true" /></button></div>
        <ReservationTable reservations={reservations.slice(0, 4)} compact />
      </section>

      <div className="connectivity-banner"><span className="connectivity-icon"><Wifi aria-hidden="true" /></span><div><strong>Hardware is looking good</strong><p>68 of 70 sensors are online across all floors.</p></div><span className="connectivity-status"><i /> 97% connected</span><button type="button" className="text-action" onClick={() => onNavigate("Hardware Monitoring")}>View devices <ArrowRight aria-hidden="true" /></button></div>
    </div>
  );
}

function ReservationTable({ reservations, compact = false }: { reservations: Reservation[]; compact?: boolean }) {
  return (
    <div className="table-scroll-wrap">
      <table className={`data-table ${compact ? "compact-table" : ""}`}>
        <thead><tr><th>Reservation</th><th>Driver</th><th>Vehicle</th><th>Bay</th><th>Arrival</th><th>Amount</th><th>Status</th></tr></thead>
        <tbody>
          {reservations.map((item) => (
            <tr key={item.id}>
              <td><span className="booking-id">{item.id}</span></td>
              <td><span className="driver-cell"><span className="small-avatar">{item.driver.split(" ").map((part) => part[0]).join("")}</span>{item.driver}</span></td>
              <td><span className="vehicle-cell">{item.category === "two-wheeler" ? <Bike aria-hidden="true" /> : <CarFront aria-hidden="true" />}{item.plate}</span></td>
              <td><span className="bay-tag">{item.bay}</span></td>
              <td>{item.arrival}</td>
              <td className="amount-cell">{formatCurrency(item.amount)}</td>
              <td><StatusPill status={item.status} /></td>
            </tr>
          ))}
          {reservations.length === 0 ? <tr><td className="empty-table-cell" colSpan={7}>No reservations match your filters.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

function ParkingManagement({ section, bays, onUpdateBay, onNotify }: { section: "Live Parking" | "Parking Layout"; bays: ParkingBay[]; onUpdateBay: (id: string, status: BayStatus) => void; onNotify: (message: string) => void }) {
  const [floor, setFloor] = useState("B1");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedBay, setSelectedBay] = useState<ParkingBay | null>(null);
  const [statusDraft, setStatusDraft] = useState<BayStatus>("available");
  const [transform, setTransform] = useState({ scale: 1, x: 16, y: 16 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef(transform);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pointerGesture = useRef<{ type: "pan" | "pinch"; x: number; y: number; offsetX: number; offsetY: number; scale: number; distance: number; centerX: number; centerY: number } | null>(null);
  const movedDuringGesture = useRef(false);
  const displayedBays = useMemo(() => bays.filter((bay) => bay.floor === floor && (category === "all" || (category === "two-wheeler" ? bay.category === "two-wheeler" : bay.category === "four-wheeler")) && bay.id.toLowerCase().includes(query.trim().toLowerCase())), [bays, category, floor, query]);
  const currentFloorBays = useMemo(() => bays.filter((bay) => bay.floor === floor), [bays, floor]);

  const applyTransform = (next: { scale: number; x: number; y: number }) => {
    transformRef.current = next;
    setTransform(next);
  };

  const zoomAt = (nextScale: number, anchorX: number, anchorY: number) => {
    const current = transformRef.current;
    const scale = Math.min(1.7, Math.max(0.65, nextScale));
    const ratio = scale / current.scale;
    applyTransform({ scale, x: anchorX - (anchorX - current.x) * ratio, y: anchorY - (anchorY - current.y) * ratio });
  };

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      const nextScale = transformRef.current.scale * Math.exp(-delta * 0.00135);
      zoomAt(nextScale, event.clientX - rect.left, event.clientY - rect.top);
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, []);

  const zoomButton = (direction: 1 | -1) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(transformRef.current.scale * (direction > 0 ? 1.18 : 1 / 1.18), rect.width / 2, rect.height / 2);
  };

  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = transformRef.current;
    if (pointers.current.size === 1) {
      pointerGesture.current = { type: "pan", x: event.clientX, y: event.clientY, offsetX: current.x, offsetY: current.y, scale: current.scale, distance: 0, centerX: 0, centerY: 0 };
    } else {
      const points = [...pointers.current.values()];
      const first = points[0];
      const second = points[1];
      if (!first || !second) return;
      const rect = target.getBoundingClientRect();
      const centerX = (first.x + second.x) / 2 - rect.left;
      const centerY = (first.y + second.y) / 2 - rect.top;
      pointerGesture.current = {
        type: "pinch", x: 0, y: 0, offsetX: current.x, offsetY: current.y, scale: current.scale,
        distance: Math.hypot(second.x - first.x, second.y - first.y), centerX, centerY,
      };
    }
  };

  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !pointerGesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = pointerGesture.current;
    if (gesture.type === "pinch") {
      const points = [...pointers.current.values()];
      const first = points[0];
      const second = points[1];
      if (!first || !second || gesture.distance <= 0) return;
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      const scale = Math.min(1.7, Math.max(0.65, gesture.scale * (distance / gesture.distance)));
      const ratio = scale / gesture.scale;
      applyTransform({ scale, x: gesture.centerX - (gesture.centerX - gesture.offsetX) * ratio, y: gesture.centerY - (gesture.centerY - gesture.offsetY) * ratio });
      movedDuringGesture.current = true;
    } else {
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) movedDuringGesture.current = true;
      applyTransform({ scale: gesture.scale, x: gesture.offsetX + dx, y: gesture.offsetY + dy });
    }
  };

  const pointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    pointerGesture.current = null;
    if (movedDuringGesture.current) window.setTimeout(() => { movedDuringGesture.current = false; }, 0);
  };

  const openBay = (bay: ParkingBay) => {
    if (movedDuringGesture.current) return;
    setSelectedBay(bay);
    setStatusDraft(bay.status);
  };

  const saveStatus = () => {
    if (!selectedBay) return;
    onUpdateBay(selectedBay.id, statusDraft);
    setSelectedBay({ ...selectedBay, status: statusDraft });
    onNotify(`${selectedBay.id} marked ${statusLabel(statusDraft).toLowerCase()}.`);
  };

  const counts = currentFloorBays.reduce((result, bay) => { result[bay.status] += 1; return result; }, { available: 0, occupied: 0, reserved: 0, held: 0, offline: 0 });

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow={section === "Live Parking" ? "LIVE OPERATIONS" : "FLOOR PLAN"} title={section === "Live Parking" ? "Live parking" : "Parking layout"} description="A real-time view of every bay across your facility." action={<Button variant="outline" onClick={() => onNotify("A fresh floor status has been requested.")}><Activity aria-hidden="true" />Refresh status</Button>} />
      <div className="parking-summary-strip app-card">
        <div><span className="live-indicator"><span className="live-indicator-dot" />Floor {floor} live</span><strong>{counts.available} <small>available</small></strong></div>
        <div><span className="status-swatch swatch-occupied" />Occupied<strong>{counts.occupied}</strong></div>
        <div><span className="status-swatch swatch-reserved" />Reserved<strong>{counts.reserved}</strong></div>
        <div><span className="status-swatch swatch-held" />Held / offline<strong>{counts.held + counts.offline}</strong></div>
        <div className="summary-update"><Clock3 aria-hidden="true" />Updated just now</div>
      </div>

      <section className="app-card parking-workspace-card">
        <div className="parking-toolbar">
          <div className="parking-floor-tabs" role="tablist" aria-label="Choose parking floor">
            {["B1", "B2", "B3"].map((value) => <button key={value} type="button" role="tab" aria-selected={floor === value} className={floor === value ? "is-active" : ""} onClick={() => { setFloor(value); applyTransform({ scale: 1, x: 16, y: 16 }); }}>{value}<small>{value === "B1" ? "Main" : value === "B2" ? "Covered" : "Extended"}</small></button>)}
          </div>
          <div className="parking-toolbar-controls">
            <div className="search-input-wrap parking-search"><Search aria-hidden="true" /><Input aria-label="Search parking bay" placeholder="Search bay ID" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></div>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="parking-category-select" aria-label="Filter by vehicle type"><Filter aria-hidden="true" /><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All vehicle types</SelectItem><SelectItem value="two-wheeler">Two-wheelers</SelectItem><SelectItem value="four-wheeler">Four-wheelers</SelectItem></SelectContent>
            </Select>
          </div>
        </div>

        <div className="layout-map-stage">
          <div className="layout-map-topline"><div><strong>{floor} · Meridian Square</strong><span>Tap any bay to inspect or change its status</span></div><div className="layout-zoom-controls"><button type="button" aria-label="Zoom out" onClick={() => zoomButton(-1)}>−</button><span>{Math.round(transform.scale * 100)}%</span><button type="button" aria-label="Zoom in" onClick={() => zoomButton(1)}>+</button><button type="button" aria-label="Reset layout view" onClick={() => applyTransform({ scale: 1, x: 16, y: 16 })}><span className="reset-zoom-icon">↺</span></button></div></div>
          <div ref={viewportRef} className="layout-viewport" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
            <div className="floor-plan" style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}>
              <div className="floor-plan-entrance"><span /><span>ENTRY / EXIT</span><span /></div>
              <div className="parking-row-label">NORTH WING · ROW A</div>
              <div className="parking-slots-grid">
                {displayedBays.map((bay) => <ParkingBayButton key={bay.id} bay={bay} onClick={() => openBay(bay)} />)}
              </div>
              <div className="parking-drive-lane"><ArrowRight aria-hidden="true" /><span>ONE-WAY DRIVE LANE</span><ArrowRight aria-hidden="true" /></div>
              <div className="parking-slots-grid parking-slots-grid-lower">
                {displayedBays.slice().reverse().map((bay) => <ParkingBayButton key={`lower-${bay.id}`} bay={bay} onClick={() => openBay(bay)} alternate />)}
              </div>
              <div className="floor-plan-footer"><span><MapPin aria-hidden="true" />Lift lobby</span><span><ShieldCheck aria-hidden="true" />Security desk</span><span><CarFront aria-hidden="true" />Accessible parking</span></div>
            </div>
          </div>
          <div className="parking-legend"><span><i className="status-swatch swatch-available" />Available</span><span><i className="status-swatch swatch-occupied" />Occupied</span><span><i className="status-swatch swatch-reserved" />Reserved</span><span><i className="status-swatch swatch-held" />Temporarily held</span><span><i className="status-swatch swatch-offline" />Offline</span><span className="legend-count">Showing {displayedBays.length} of 24 bays</span></div>
        </div>
      </section>

      <div className="parking-bottom-grid">
        <section className="app-card floor-detail-card"><div className="card-heading-row"><div><p className="card-kicker">FLOOR DETAILS</p><h2 className="card-title">{floor} quick view</h2></div><span className="floor-name-badge">{floor}</span></div><div className="floor-detail-stats"><div><strong>{counts.available}</strong><span>Available</span></div><div><strong>{counts.occupied}</strong><span>Occupied</span></div><div><strong>{counts.reserved}</strong><span>Reserved</span></div><div><strong>{counts.offline}</strong><span>Offline</span></div></div><div className="floor-detail-note"><Lightbulb aria-hidden="true" /><span>Use the bay search or vehicle filter to locate a space quickly.</span></div></section>
        <section className="app-card device-health-card"><div className="card-heading-row"><div><p className="card-kicker">CONNECTIVITY</p><h2 className="card-title">Floor devices</h2></div><span className="healthy-pill"><i /> Healthy</span></div><div className="device-row"><span className="device-symbol"><Signal aria-hidden="true" /></span><span><strong>Bay sensors</strong><small>22 of 24 reporting</small></span><strong className="device-value">92%</strong></div><div className="device-row"><span className="device-symbol"><Lightbulb aria-hidden="true" /></span><span><strong>LED indicators</strong><small>24 of 24 responding</small></span><strong className="device-value">100%</strong></div><div className="device-row"><span className="device-symbol"><Building2 aria-hidden="true" /></span><span><strong>Entry gates</strong><small>2 of 2 online</small></span><strong className="device-value">100%</strong></div></section>
      </div>

      <Dialog open={Boolean(selectedBay)} onOpenChange={(open) => { if (!open) setSelectedBay(null); }}>
        <DialogContent className="bay-dialog">
          {selectedBay ? <>
            <DialogHeader>
              <div className="dialog-title-line"><span className={`bay-dialog-icon status-${selectedBay.status}`}>{selectedBay.category === "two-wheeler" ? <Bike aria-hidden="true" /> : <CarFront aria-hidden="true" />}</span><div><DialogTitle>{selectedBay.id}</DialogTitle><DialogDescription>{selectedBay.floor} · {selectedBay.category === "two-wheeler" ? "Two-wheeler bay" : "Four-wheeler bay"}</DialogDescription></div></div>
            </DialogHeader>
            <div className="bay-info-grid"><div><span>Current status</span><strong className={`bay-status-text text-${selectedBay.status}`}>{statusLabel(selectedBay.status)}</strong></div><div><span>Sensor ID</span><strong>{selectedBay.sensor}</strong></div>{selectedBay.vehicle ? <div><span>Vehicle plate</span><strong>{selectedBay.vehicle}</strong></div> : null}{selectedBay.customer ? <div><span>Driver / guest</span><strong>{selectedBay.customer}</strong></div> : null}<div><span>Floor zone</span><strong>North wing · A{selectedBay.row + 1}</strong></div><div><span>Last sensor ping</span><strong>Just now</strong></div></div>
            <div className="status-edit-box"><Label htmlFor="bay-status-select">Change bay status</Label><Select value={statusDraft} onValueChange={(value) => setStatusDraft(value as BayStatus)}><SelectTrigger id="bay-status-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="available">Available</SelectItem><SelectItem value="occupied">Occupied</SelectItem><SelectItem value="reserved">Reserved</SelectItem><SelectItem value="held">Temporarily held</SelectItem><SelectItem value="offline">Unavailable / offline</SelectItem></SelectContent></Select></div>
            <DialogFooter><Button variant="outline" onClick={() => setSelectedBay(null)}>Close</Button><Button onClick={saveStatus}><Check aria-hidden="true" />Save status</Button></DialogFooter>
          </> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ParkingBayButton({ bay, onClick, alternate = false }: { bay: ParkingBay; onClick: () => void; alternate?: boolean }) {
  return (
    <button type="button" className={`parking-slot status-${bay.status} ${alternate ? "slot-alternate" : ""}`} aria-label={`${bay.id}, ${statusLabel(bay.status)}, ${bay.category === "two-wheeler" ? "two-wheeler" : "four-wheeler"}`} title={`${bay.id} · ${statusLabel(bay.status)}`} onClick={onClick}>
      <span className="parking-slot-icon">{bay.category === "two-wheeler" ? <Bike aria-hidden="true" /> : <CarFront aria-hidden="true" />}</span><span className="parking-slot-id">{bay.id.slice(-3)}</span><i />
    </button>
  );
}

function ReservationsWorkspace({ bays, reservations, onUpdateBay, onReservationsChange, onNotify }: { bays: ParkingBay[]; reservations: Reservation[]; onUpdateBay: (id: string, status: BayStatus) => void; onReservationsChange: React.Dispatch<React.SetStateAction<Reservation[]>>; onNotify: (message: string) => void }) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [driver, setDriver] = useState("");
  const [plate, setPlate] = useState("");
  const [category, setCategory] = useState<VehicleCategory>("four-wheeler");
  const [bayId, setBayId] = useState("");
  const [arrival, setArrival] = useState("10:30");
  const [duration, setDuration] = useState("3");
  const filtered = reservations.filter((item) => (statusFilter === "all" || item.status.toLowerCase() === statusFilter) && `${item.id} ${item.driver} ${item.plate} ${item.bay}`.toLowerCase().includes(query.toLowerCase()));
  const openSpaces = bays.filter((bay) => bay.status === "available" && bay.category === category);

  const createReservation = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const bay = openSpaces.find((item) => item.id === bayId) ?? openSpaces[0];
    if (!driver.trim() || !plate.trim() || !bay) return;
    const tariff = category === "two-wheeler" ? DEFAULT_TARIFFS["two-wheeler"] : DEFAULT_TARIFFS["four-wheeler"];
    const newItem: Reservation = {
      id: `PG-${2842 + reservations.length - initialReservations.length}`,
      driver: driver.trim(),
      plate: plate.trim().toUpperCase(),
      category,
      bay: bay.id,
      arrival: new Date(`2026-01-01T${arrival}:00`).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      duration: `${duration} hrs`,
      amount: calculateParkingCharge(Number(duration), tariff),
      status: "Confirmed",
    };
    onReservationsChange((current) => [newItem, ...current]);
    onUpdateBay(bay.id, "reserved");
    setDialogOpen(false);
    setDriver("");
    setPlate("");
    setBayId("");
    onNotify(`${newItem.id} reserved at ${bay.id}.`);
  };

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow="BOOKING MANAGEMENT" title="Reservations" description="Review arrivals, check-in activity, and upcoming bookings." action={<Button onClick={() => setDialogOpen(true)}><Plus aria-hidden="true" />New reservation</Button>} />
      <div className="metrics-grid metrics-grid-three reservation-metrics"><MetricCard title="Today’s reservations" value="148" change="9.3%" icon={CalendarDays} /><MetricCard title="Awaiting arrival" value="32" icon={Clock3} tone="amber" /><MetricCard title="Checked in" value="91" icon={CheckCircle2} tone="available" /></div>
      <section className="app-card reservations-panel">
        <div className="reservation-filter-bar"><div className="search-input-wrap"><Search aria-hidden="true" /><Input aria-label="Search reservations" placeholder="Search driver, plate, booking ID…" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="filter-select" aria-label="Filter reservation status"><Filter aria-hidden="true" /><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="confirmed">Confirmed</SelectItem><SelectItem value="in progress">In progress</SelectItem><SelectItem value="arrived">Arrived</SelectItem><SelectItem value="cancelled">Cancelled</SelectItem></SelectContent></Select><Button variant="outline" onClick={() => downloadCsv("parkgrid-reservations.csv", [["Reservation", "Driver", "Plate", "Bay", "Arrival", "Amount", "Status"], ...filtered.map((item) => [item.id, item.driver, item.plate, item.bay, item.arrival, item.amount, item.status])])}><Download aria-hidden="true" />Export CSV</Button></div>
        <ReservationTable reservations={filtered} />
        <div className="table-footer"><span>Showing <strong>{filtered.length}</strong> of {reservations.length} reservations</span><div className="page-controls"><button type="button" disabled aria-label="Previous page">‹</button><span>1</span><button type="button" aria-label="Next page" onClick={() => onNotify("You’re viewing all sample reservations.")}>›</button></div></div>
      </section>
      <div className="reservation-note"><ShieldCheck aria-hidden="true" /><span>Reservations are shown in demo mode. No customer payments or real vehicle details are connected.</span></div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="new-booking-dialog">
          <DialogHeader><DialogTitle>Create a reservation</DialogTitle><DialogDescription>Assign an available bay and add a demo booking to today’s schedule.</DialogDescription></DialogHeader>
          <form onSubmit={createReservation} className="dialog-form">
            <div className="form-two-columns"><div className="form-field"><Label htmlFor="reservation-driver">Driver name</Label><Input id="reservation-driver" required value={driver} onChange={(event) => setDriver(event.currentTarget.value)} placeholder="e.g. Maya Iyer" /></div><div className="form-field"><Label htmlFor="reservation-plate">Vehicle plate</Label><Input id="reservation-plate" required value={plate} onChange={(event) => setPlate(event.currentTarget.value)} placeholder="KA 01 AB 1234" /></div></div>
            <div className="form-two-columns"><div className="form-field"><Label htmlFor="reservation-category">Vehicle type</Label><Select value={category} onValueChange={(value) => { setCategory(value as VehicleCategory); setBayId(""); }}><SelectTrigger id="reservation-category"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="four-wheeler">Four-wheeler</SelectItem><SelectItem value="two-wheeler">Two-wheeler</SelectItem></SelectContent></Select></div><div className="form-field"><Label htmlFor="reservation-bay">Available bay</Label><Select value={bayId || openSpaces[0]?.id || "none"} onValueChange={setBayId}><SelectTrigger id="reservation-bay"><SelectValue /></SelectTrigger><SelectContent>{openSpaces.length ? openSpaces.map((bay) => <SelectItem key={bay.id} value={bay.id}>{bay.id} · {bay.floor}</SelectItem>) : <SelectItem value="none" disabled>No open bays</SelectItem>}</SelectContent></Select></div></div>
            <div className="form-two-columns"><div className="form-field"><Label htmlFor="reservation-arrival">Arrival time</Label><Input id="reservation-arrival" type="time" value={arrival} onChange={(event) => setArrival(event.currentTarget.value)} /></div><div className="form-field"><Label htmlFor="reservation-duration">Duration (hours)</Label><Input id="reservation-duration" type="number" min="1" max="24" value={duration} onChange={(event) => setDuration(event.currentTarget.value)} /></div></div>
            <div className="reservation-price-preview"><span>Estimated parking fee</span><strong>{formatCurrency(calculateParkingCharge(Number(duration), category === "two-wheeler" ? DEFAULT_TARIFFS["two-wheeler"] : DEFAULT_TARIFFS["four-wheeler"]))}</strong></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={!openSpaces.length}>Confirm reservation</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function VehicleManagement({ percent, onPercentChange, usableArea, onAreaChange, onNotify, tariffs }: { percent: number; onPercentChange: (value: number) => void; usableArea: number; onAreaChange: (value: number) => void; onNotify: (message: string) => void; tariffs: Record<VehicleCategory, Tariff> }) {
  const allocation = calculateVehicleAllocation(usableArea, percent);
  const twoWheelerHourly = calculateParkingCharge(4, tariffs["two-wheeler"]);
  const fourWheelerHourly = calculateParkingCharge(4, tariffs["four-wheeler"]);
  const twoWheelerMonthly = Math.round(allocation.twoWheelerCapacity * twoWheelerHourly * 0.57 * 30);
  const fourWheelerMonthly = Math.round(allocation.fourWheelerCapacity * fourWheelerHourly * 0.68 * 30);
  const scenarios = [30, 40, 50, 60].map((mix) => {
    const value = calculateVehicleAllocation(usableArea, mix);
    return { mix: `${mix}%`, "Two-wheelers": Math.round(value.twoWheelerCapacity * twoWheelerHourly * 0.57), "Four-wheelers": Math.round(value.fourWheelerCapacity * fourWheelerHourly * 0.68) };
  });

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow="SPACE PLANNING" title="Vehicle management" description="Balance your usable area between vehicle categories and compare capacity." action={<Button variant="outline" onClick={() => onNotify("Allocation scenario saved for review.")}><FileText aria-hidden="true" />Save scenario</Button>} />
      <div className="allocation-rule-banner"><span><ShieldCheck aria-hidden="true" /></span><div><strong>Mixed-category allocation rule</strong><p>Two-wheelers can use up to 60% of usable area. The remaining area is reserved for four-wheelers.</p></div><span className="rule-badge">60% MAX</span></div>
      <div className="allocation-grid">
        <section className="app-card allocation-control-card">
          <div className="card-heading-row"><div><p className="card-kicker">ALLOCATION CONTROLS</p><h2 className="card-title">Set area by vehicle type</h2></div><span className="subtle-icon"><SlidersHorizontal aria-hidden="true" /></span></div>
          <div className="usable-area-control"><Label htmlFor="usable-area">Usable parking area</Label><div className="area-input-wrap"><Input id="usable-area" type="number" min="1" max="100000" value={usableArea} onChange={(event) => onAreaChange(Math.max(0, Number(event.currentTarget.value)))} /><span>m²</span></div><small>Excludes ramps, aisles, and shared circulation.</small></div>
          <div className="allocation-slider-head"><div><span className="allocation-dot dot-green" />Two-wheelers</div><strong>{allocation.twoWheelerPercent}%</strong></div>
          <Slider aria-label="Two-wheeler area allocation" min={0} max={60} step={1} value={[allocation.twoWheelerPercent]} onValueChange={(value) => onPercentChange(Math.min(60, value[0] ?? 0))} />
          <div className="slider-scale"><span>0%</span><span>30%</span><span>60% limit</span></div>
          <div className="allocation-visual"><div className="allocation-segment two-segment" style={{ width: `${allocation.twoWheelerPercent}%` }}><Bike aria-hidden="true" /><span>{allocation.twoWheelerArea.toLocaleString("en-IN")} m²</span></div><div className="allocation-segment four-segment" style={{ width: `${100 - allocation.twoWheelerPercent}%` }}><CarFront aria-hidden="true" /><span>{allocation.fourWheelerArea.toLocaleString("en-IN")} m²</span></div></div>
          <div className="allocation-labels"><span>Two-wheelers</span><span>Four-wheelers · {100 - allocation.twoWheelerPercent}%</span></div>
          <div className="allocation-guardrail"><AlertTriangle aria-hidden="true" /><span>Allocation is capped at <strong>60%</strong> for two-wheelers in every mixed-category scenario.</span></div>
        </section>
        <section className="app-card capacity-card">
          <div className="card-heading-row"><div><p className="card-kicker">ESTIMATED CAPACITY</p><h2 className="card-title">What fits in this area</h2></div><span className="capacity-info"><CircleHelp aria-hidden="true" /></span></div>
          <div className="capacity-estimates">
            <article><span className="capacity-icon capacity-icon-bike"><Bike aria-hidden="true" /></span><span className="capacity-copy"><small>Two-wheelers</small><strong>{allocation.twoWheelerCapacity.toLocaleString("en-IN")}</strong><span>estimated bays</span></span></article>
            <article><span className="capacity-icon capacity-icon-car"><CarFront aria-hidden="true" /></span><span className="capacity-copy"><small>Four-wheelers</small><strong>{allocation.fourWheelerCapacity.toLocaleString("en-IN")}</strong><span>estimated bays</span></span></article>
          </div>
          <div className="dimension-note"><span><Bike aria-hidden="true" />2W bay <strong>{allocation.twoWheelerBayArea.toFixed(1)} m²</strong></span><span><CarFront aria-hidden="true" />4W bay <strong>{allocation.fourWheelerBayArea.toFixed(1)} m²</strong></span></div>
          <div className="revenue-estimates"><div><span>Two-wheeler monthly estimate</span><strong>{formatCurrency(twoWheelerMonthly)}</strong></div><div><span>Four-wheeler monthly estimate</span><strong>{formatCurrency(fourWheelerMonthly)}</strong></div></div>
          <div className="capacity-footnote"><Activity aria-hidden="true" />Revenue model uses 57% two-wheeler and 68% four-wheeler occupancy.</div>
        </section>
      </div>
      <section className="app-card scenario-card"><div className="card-heading-row"><div><p className="card-kicker">SCENARIO COMPARISON</p><h2 className="card-title">Estimated hourly revenue by area mix</h2></div><span className="period-badge">Based on current tariffs</span></div><div className="chart-wrap chart-wrap-medium"><ResponsiveContainer width="100%" height="100%"><BarChart data={scenarios} margin={{ top: 8, right: 14, bottom: 0, left: -12 }}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" /><XAxis dataKey="mix" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} /><ChartTooltip formatter={(value) => [formatCurrency(Number(value)), "Estimated hourly revenue"]} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} /><Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} /><Bar dataKey="Two-wheelers" fill="var(--available)" radius={[4, 4, 0, 0]} /><Bar dataKey="Four-wheelers" fill="var(--primary)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></section>
    </div>
  );
}

function PricingWorkspace({ tariffs, onChange, onNotify }: { tariffs: Record<VehicleCategory, Tariff>; onChange: React.Dispatch<React.SetStateAction<Record<VehicleCategory, Tariff>>>; onNotify: (message: string) => void }) {
  const [selectedHours, setSelectedHours] = useState(6);
  const updateTariff = (category: VehicleCategory, field: keyof Tariff, value: number) => onChange((current) => ({ ...current, [category]: { ...current[category], [field]: Math.max(0, value) } }));

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow="TARIFF CONFIGURATION" title="Pricing & tariffs" description="Set clear hourly slabs for each vehicle category." action={<Button onClick={() => onNotify("Your sample tariff settings have been saved.")}><Check aria-hidden="true" />Save changes</Button>} />
      <div className="pricing-explainer"><span className="pricing-explainer-icon"><CreditCard aria-hidden="true" /></span><div><strong>Transparent, slab-based pricing</strong><p>Each category gets a fixed base period, a configurable hourly rate after that, and an optional daily cap.</p></div><span className="currency-chip">INR · ₹</span></div>
      <div className="tariff-grid">
        {(["two-wheeler", "four-wheeler"] as const).map((category) => {
          const tariff = tariffs[category];
          const Icon = category === "two-wheeler" ? Bike : CarFront;
          return (
            <section className="app-card tariff-card" key={category}>
              <div className="tariff-card-heading"><span className={`tariff-category-icon ${category === "two-wheeler" ? "tone-available" : "tone-primary"}`}><Icon aria-hidden="true" /></span><div><p className="card-kicker">{category === "two-wheeler" ? "TWO-WHEELERS" : "FOUR-WHEELERS"}</p><h2 className="card-title">{category === "two-wheeler" ? "Two-wheeler tariff" : "Four-wheeler tariff"}</h2></div><span className="active-tariff"><i />Active</span></div>
              <div className="tariff-fields"><div className="form-field"><Label htmlFor={`${category}-base-hours`}>Base period</Label><div className="input-with-suffix"><Input id={`${category}-base-hours`} type="number" min="1" max="24" value={tariff.baseHours} onChange={(event) => updateTariff(category, "baseHours", Number(event.currentTarget.value))} /><span>hours</span></div></div><div className="form-field"><Label htmlFor={`${category}-base-amount`}>Base amount</Label><div className="input-with-prefix"><span>₹</span><Input id={`${category}-base-amount`} type="number" min="0" value={tariff.baseAmount} onChange={(event) => updateTariff(category, "baseAmount", Number(event.currentTarget.value))} /></div></div><div className="form-field"><Label htmlFor={`${category}-extra`}>Each additional hour</Label><div className="input-with-prefix"><span>₹</span><Input id={`${category}-extra`} type="number" min="0" value={tariff.additionalHourAmount} onChange={(event) => updateTariff(category, "additionalHourAmount", Number(event.currentTarget.value))} /></div></div><div className="form-field"><Label htmlFor={`${category}-cap`}>Daily maximum</Label><div className="input-with-prefix"><span>₹</span><Input id={`${category}-cap`} type="number" min="0" value={tariff.dailyMaximum} onChange={(event) => updateTariff(category, "dailyMaximum", Number(event.currentTarget.value))} /></div></div></div>
              <div className="tariff-formula"><span>Formula</span><strong>First {tariff.baseHours} hrs · {formatCurrency(tariff.baseAmount)}</strong><span>then {formatCurrency(tariff.additionalHourAmount)} per extra hour</span><span>capped at {formatCurrency(tariff.dailyMaximum)} / day</span></div>
            </section>
          );
        })}
      </div>
      <section className="app-card pricing-preview-card"><div className="card-heading-row"><div><p className="card-kicker">CUSTOMER PREVIEW</p><h2 className="card-title">See exactly what a driver pays</h2></div><div className="hours-stepper"><button type="button" aria-label="Decrease preview duration" onClick={() => setSelectedHours((hours) => Math.max(1, hours - 1))}>−</button><strong>{selectedHours} hours</strong><button type="button" aria-label="Increase preview duration" onClick={() => setSelectedHours((hours) => Math.min(24, hours + 1))}>+</button></div></div><div className="price-preview-grid">{(["two-wheeler", "four-wheeler"] as const).map((category) => <div className="price-preview-item" key={category}><span>{category === "two-wheeler" ? <Bike aria-hidden="true" /> : <CarFront aria-hidden="true" />}{category === "two-wheeler" ? "Two-wheelers" : "Four-wheelers"}</span><strong>{formatCurrency(calculateParkingCharge(selectedHours, tariffs[category]))}</strong><small>for {selectedHours} hours</small></div>)}</div></section>
      <div className="reservation-note"><ShieldCheck aria-hidden="true" /><span>These prices are demo values. Update them to match your facility’s approved tariffs before launch.</span></div>
    </div>
  );
}

function AnalyticsWorkspace() {
  const [range, setRange] = useState("7 days");
  const summary = range === "30 days" ? { revenue: "₹18,42,600", bookings: "14,284", occupancy: "74.8%" } : range === "90 days" ? { revenue: "₹52,18,900", bookings: "41,083", occupancy: "72.9%" } : { revenue: "₹4,64,760", bookings: "3,738", occupancy: "75.4%" };

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow="PERFORMANCE" title="Revenue analytics" description="Understand collection trends, utilization, and booking mix." action={<Button variant="outline" onClick={() => downloadCsv("parkgrid-revenue-demo.csv", [["Day", "Revenue INR", "Bookings"], ...weeklyRevenue.map((day) => [day.day, day.revenue, day.bookings])])}><Download aria-hidden="true" />Export report</Button>} />
      <div className="analytics-range-tabs" role="group" aria-label="Analytics date range">{["7 days", "30 days", "90 days"].map((item) => <button key={item} type="button" aria-pressed={range === item} className={range === item ? "is-active" : ""} onClick={() => setRange(item)}>{item}</button>)}</div>
      <div className="metrics-grid metrics-grid-three"><MetricCard title="Total revenue" value={summary.revenue} change="10.6%" icon={CreditCard} detail={`Selected period · ${range}`} /><MetricCard title="Paid sessions" value={summary.bookings} change="7.8%" icon={TicketCheck} tone="available" detail="Reservations and walk-ins" /><MetricCard title="Average occupancy" value={summary.occupancy} icon={Gauge} tone="reserved" detail="Across all active floors" /></div>
      <section className="app-card chart-card analytics-main-chart"><div className="card-heading-row"><div><p className="card-kicker">COLLECTIONS</p><h2 className="card-title">Revenue and paid sessions</h2></div><span className="chart-note"><span className="legend-dot dot-blue" />Revenue <span className="legend-dot dot-green" />Bookings</span></div><div className="chart-wrap chart-wrap-tall"><ResponsiveContainer width="100%" height="100%"><LineChart data={weeklyRevenue} margin={{ top: 10, right: 14, bottom: 0, left: -14 }}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} /><YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} /><YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} /><ChartTooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} formatter={(value, name) => [name === "revenue" ? formatCurrency(Number(value)) : value, name === "revenue" ? "Revenue" : "Paid sessions"]} /><Line yAxisId="left" type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--primary)" }} activeDot={{ r: 5 }} /><Line yAxisId="right" type="monotone" dataKey="bookings" stroke="var(--available)" strokeWidth={2} dot={{ r: 3, fill: "var(--available)" }} /></LineChart></ResponsiveContainer></div></section>
      <div className="analytics-lower-grid"><section className="app-card analytics-insight-card"><span className="insight-icon"><ArrowUpRight aria-hidden="true" /></span><p className="card-kicker">OPERATOR INSIGHT</p><h2>Saturday is your highest-earning day.</h2><p>Collections peak between 1:00 PM and 4:00 PM. Consider opening the B3 overflow area before the afternoon rush.</p><span className="insight-footnote">Based on 90 days of sample activity</span></section><section className="app-card peak-hours-card"><div className="card-heading-row"><div><p className="card-kicker">BUSIEST WINDOWS</p><h2 className="card-title">Average occupancy by time</h2></div></div><div className="peak-hours-list">{[{ time: "10 AM – 12 PM", percent: 62 }, { time: "12 PM – 2 PM", percent: 84 }, { time: "2 PM – 4 PM", percent: 91 }, { time: "4 PM – 6 PM", percent: 73 }].map((item) => <div className="peak-hour-row" key={item.time}><span>{item.time}</span><div className="progress-track"><i style={{ width: `${item.percent}%` }} /></div><strong>{item.percent}%</strong></div>)}</div></section></div>
    </div>
  );
}

function HardwareWorkspace({ onNotify }: { onNotify: (message: string) => void }) {
  const [pinging, setPinging] = useState(false);
  const [resolved, setResolved] = useState(false);
  const [devicesEnabled, setDevicesEnabled] = useState(true);
  const runDiagnostics = () => {
    setPinging(true);
    window.setTimeout(() => { setPinging(false); onNotify("Diagnostics complete. 68 of 70 sensors responded."); }, 700);
  };
  const devices = [
    { name: "Bay occupancy sensors", id: "68 / 70 online", icon: Signal, state: "2 need attention", tone: "amber" },
    { name: "LED bay indicators", id: "70 / 70 online", icon: Lightbulb, state: "All operational", tone: "available" },
    { name: "Vehicle entry gates", id: "4 / 4 online", icon: Building2, state: "All operational", tone: "available" },
    { name: "Payment terminals", id: "12 / 12 online", icon: CreditCard, state: "All operational", tone: "available" },
  ];

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow="CONNECTED INFRASTRUCTURE" title="Hardware monitoring" description="Check the health of sensors, indicators, gates, and terminals." action={<Button variant="outline" onClick={runDiagnostics} disabled={pinging}><Activity aria-hidden="true" />{pinging ? "Checking…" : "Run diagnostics"}</Button>} />
      <div className="hardware-health-hero"><div className="health-gauge"><span>97<small>%</small></span></div><div className="health-copy"><p className="card-kicker">OVERALL CONNECTIVITY</p><h2>Systems are operational</h2><p>154 of 156 connected devices are reporting normally.</p><span className="last-check"><Clock3 aria-hidden="true" />Last checked just now</span></div><div className="health-status-chip"><span />Operational</div></div>
      <div className="metrics-grid metrics-grid-three"><MetricCard title="Online devices" value="154" icon={Wifi} tone="available" detail="Across 4 hardware groups" /><MetricCard title="Needs attention" value="2" icon={AlertTriangle} tone="amber" detail="Both on basement level 2" /><MetricCard title="Offline duration" value="8 min" icon={Clock3} tone="occupied" detail="Longest active interruption" /></div>
      <div className="hardware-grid">{devices.map(({ name, id, icon: Icon, state, tone }) => <article className="app-card hardware-device-card" key={name}><div className="hardware-device-top"><span className={`hardware-device-icon tone-${tone}`}><Icon aria-hidden="true" /></span><span className={`device-state-chip ${tone}`}><i />{tone === "amber" ? "Attention" : "Online"}</span></div><h2>{name}</h2><p>{id}</p><div className="hardware-device-footer"><span>{state}</span><button type="button" aria-label={`View ${name} details`} onClick={() => onNotify(`${name}: ${state}.`)}><ArrowRight aria-hidden="true" /></button></div></article>)}</div>
      <div className="hardware-lower-grid"><section className="app-card alerts-panel"><div className="card-heading-row"><div><p className="card-kicker">ACTIVE ALERTS</p><h2 className="card-title">Needs a closer look</h2></div>{!resolved ? <span className="alert-count">2</span> : <span className="healthy-pill"><i />Clear</span>}</div>{resolved ? <div className="all-clear-state"><CheckCircle2 aria-hidden="true" /><span>No open hardware alerts.</span></div> : <><div className="hardware-alert"><span className="alert-severity-dot" /><div><strong>Sensor heartbeat missed</strong><p>Bay B2-021 · Sensor SG-2006 · Last ping 8 min ago</p><small>Connection may be temporarily unstable.</small></div><span className="alert-time">8m</span></div><div className="hardware-alert"><span className="alert-severity-dot" /><div><strong>Sensor response delayed</strong><p>Bay B2-023 · Sensor SG-2008 · Last ping 11 min ago</p><small>Check the local gateway connection.</small></div><span className="alert-time">11m</span></div><Button variant="outline" size="sm" onClick={() => { setResolved(true); onNotify("Demo alerts marked as resolved."); }}>Mark alerts resolved</Button></>}</section><section className="app-card gateway-panel"><div className="card-heading-row"><div><p className="card-kicker">GATEWAY</p><h2 className="card-title">Floor B2 gateway</h2></div><span className="healthy-pill"><i />Connected</span></div><div className="gateway-visual"><span className="gateway-node"><Radio aria-hidden="true" /></span><div className="gateway-pulse-line" /><span className="gateway-node gateway-node-small"><Signal aria-hidden="true" /></span></div><div className="gateway-data"><div><span>Signal strength</span><strong>−62 dBm</strong></div><div><span>Response time</span><strong>42 ms</strong></div><div><span>Device reporting</span><strong>22 / 24</strong></div></div><Button variant="outline" size="sm" className="gateway-toggle" onClick={() => { setDevicesEnabled((value) => !value); onNotify(`Demo gateway ${devicesEnabled ? "paused" : "reconnected"}.`); }}><Wifi aria-hidden="true" />{devicesEnabled ? "Pause demo gateway" : "Reconnect gateway"}</Button></section></div>
    </div>
  );
}

function FacilitySettings({ onNotify }: { onNotify: (message: string) => void }) {
  const [facilityName, setFacilityName] = useState("Meridian Square");
  const [address, setAddress] = useState("Outer Ring Road, Bengaluru");
  const [opening, setOpening] = useState("06:00");
  const [closing, setClosing] = useState("23:00");
  const [capacity, setCapacity] = useState("1248");
  const [accessibility, setAccessibility] = useState(true);

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onNotify("Facility settings saved in this demo session.");
  };

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow="FACILITY CONFIGURATION" title="Facility settings" description="Manage the details drivers and operators see for this location." action={<Button form="facility-settings-form" type="submit"><Check aria-hidden="true" />Save settings</Button>} />
      <form id="facility-settings-form" className="settings-layout" onSubmit={save}>
        <div className="settings-main-column">
          <section className="app-card settings-card"><div className="settings-section-heading"><span className="settings-section-icon"><Building2 aria-hidden="true" /></span><div><h2>Facility details</h2><p>Basic information for this parking location.</p></div></div><div className="settings-fields"><div className="form-field"><Label htmlFor="facility-name">Facility name</Label><Input id="facility-name" value={facilityName} onChange={(event) => setFacilityName(event.currentTarget.value)} /></div><div className="form-field"><Label htmlFor="facility-address">Address</Label><Input id="facility-address" value={address} onChange={(event) => setAddress(event.currentTarget.value)} /></div><div className="form-field"><Label htmlFor="facility-spaces">Total parking spaces</Label><Input id="facility-spaces" type="number" min="1" value={capacity} onChange={(event) => setCapacity(event.currentTarget.value)} /></div><div className="form-field"><Label htmlFor="facility-timezone">Timezone</Label><Select defaultValue="kolkata"><SelectTrigger id="facility-timezone"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="kolkata">India Standard Time · UTC+05:30</SelectItem><SelectItem value="utc">Coordinated Universal Time · UTC</SelectItem></SelectContent></Select></div></div></section>
          <section className="app-card settings-card"><div className="settings-section-heading"><span className="settings-section-icon"><Clock3 aria-hidden="true" /></span><div><h2>Operating hours</h2><p>Set the usual hours the facility accepts new entries.</p></div></div><div className="settings-hours"><div className="form-field"><Label htmlFor="opening-time">Opens at</Label><Input id="opening-time" type="time" value={opening} onChange={(event) => setOpening(event.currentTarget.value)} /></div><span className="hours-divider">to</span><div className="form-field"><Label htmlFor="closing-time">Closes at</Label><Input id="closing-time" type="time" value={closing} onChange={(event) => setClosing(event.currentTarget.value)} /></div></div><div className="settings-inline-note"><CalendarDays aria-hidden="true" />Hours apply every day in this demo.</div></section>
          <section className="app-card settings-card"><div className="settings-section-heading"><span className="settings-section-icon"><ShieldCheck aria-hidden="true" /></span><div><h2>Driver amenities</h2><p>Choose the amenities visible in the driver experience.</p></div></div><div className="amenity-checklist"><label><input type="checkbox" defaultChecked /> CCTV monitored</label><label><input type="checkbox" defaultChecked /> 24/7 security desk</label><label><input type="checkbox" defaultChecked /> EV charging bays</label><label><input type="checkbox" defaultChecked /> Covered parking</label><label><input type="checkbox" checked={accessibility} onChange={(event) => setAccessibility(event.currentTarget.checked)} /> Accessible parking</label></div></section>
        </div>
        <aside className="app-card settings-side-card"><span className="settings-preview-icon"><Building2 aria-hidden="true" /></span><p className="card-kicker">DRIVER PREVIEW</p><h2>{facilityName || "Your facility"}</h2><p className="settings-preview-address"><MapPin aria-hidden="true" />{address || "Facility address"}</p><div className="settings-preview-divider" /><div className="preview-line"><span>Spaces</span><strong>{Number(capacity || 0).toLocaleString("en-IN")}</strong></div><div className="preview-line"><span>Hours</span><strong>{opening}–{closing}</strong></div><div className="preview-line"><span>Accessibility</span><strong>{accessibility ? "Available" : "Not listed"}</strong></div><div className="settings-preview-notice"><CheckCircle2 aria-hidden="true" />Changes stay in this local demo.</div></aside>
      </form>
    </div>
  );
}

function AdminWorkspace({ section, onNavigate, onNotify }: { section: AdminSection; onNavigate: (section: string) => void; onNotify: (message: string) => void }) {
  const [operatorDialogOpen, setOperatorDialogOpen] = useState(false);
  const [operatorName, setOperatorName] = useState("");
  const [operators, setOperators] = useState(["Alex Morgan", "Priya Desai", "Karan Shah", "Nisha Thomas"]);
  const [facilityFilter, setFacilityFilter] = useState("");
  const facilities = [
    { name: "Meridian Square", city: "Bengaluru", spaces: 1248, occupancy: 77, revenue: "₹84,260", status: "Healthy" },
    { name: "Northstar Galleria", city: "Mumbai", spaces: 986, occupancy: 69, revenue: "₹68,940", status: "Healthy" },
    { name: "Lakeview Business Park", city: "Pune", spaces: 724, occupancy: 82, revenue: "₹55,180", status: "Attention" },
    { name: "Cedar Point Centre", city: "Hyderabad", spaces: 1104, occupancy: 63, revenue: "₹43,810", status: "Healthy" },
  ];
  const visibleFacilities = facilities.filter((facility) => `${facility.name} ${facility.city}`.toLowerCase().includes(facilityFilter.toLowerCase()));
  const addOperator = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!operatorName.trim()) return;
    setOperators((current) => [operatorName.trim(), ...current]);
    setOperatorName("");
    setOperatorDialogOpen(false);
    onNotify("Operator added to this demo workspace.");
  };

  const heading = section === "Overview" ? ["NETWORK OVERVIEW", "ParkGrid network", "A clear view of every connected facility and operator."] : section === "Facilities" ? ["FACILITY MANAGEMENT", "All facilities", "Review occupancy, collections, and connectivity across your network."] : section === "Operators" ? ["TEAM MANAGEMENT", "Operators", "Manage the people responsible for your facilities."] : section === "Users" ? ["USER DIRECTORY", "Platform users", "View driver activity and account health across the network."] : section === "System Alerts" ? ["SYSTEM HEALTH", "System alerts", "Prioritize the infrastructure issues that need attention."] : ["NETWORK PERFORMANCE", "Platform analytics", "Compare trends and revenue across your connected locations."];

  return (
    <div className="dashboard-stack">
      <SectionHeading eyebrow={heading[0] ?? "NETWORK OVERVIEW"} title={heading[1] ?? "ParkGrid network"} description={heading[2] ?? "Network activity and facility health."} action={section === "Operators" ? <Button onClick={() => setOperatorDialogOpen(true)}><Plus aria-hidden="true" />Add operator</Button> : section === "Facilities" ? <Button variant="outline" onClick={() => onNotify("Facility onboarding is not connected in this demo.")}><Plus aria-hidden="true" />Add facility</Button> : undefined} />
      {section === "Overview" || section === "Analytics" ? <>
        <div className="metrics-grid metrics-grid-four"><MetricCard title="Registered facilities" value="18" change="2 new" icon={Building2} /><MetricCard title="Parking spaces" value="18,420" icon={ParkingCircle} tone="available" detail="Across all active sites" /><MetricCard title="Active operators" value={String(operators.length + 42)} icon={Users} tone="reserved" detail="Across 18 facilities" /><MetricCard title="Platform transactions" value="12,840" change="14.2%" icon={CreditCard} tone="occupied" detail="Current month · demo data" /></div>
        <div className="dashboard-grid dashboard-grid-main"><section className="app-card chart-card"><div className="card-heading-row"><div><p className="card-kicker">NETWORK UTILIZATION</p><h2 className="card-title">Occupancy across the network</h2></div><span className="network-average-pill"><span />72.6% avg.</span></div><div className="chart-wrap chart-wrap-tall"><ResponsiveContainer width="100%" height="100%"><AreaChart data={occupancyTrend} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" /><XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} /><ChartTooltip formatter={(value) => [`${value}%`, "Network occupancy"]} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} /><Area type="monotone" dataKey="occupancy" stroke="var(--primary)" strokeWidth={2.5} fill="url(#occupancyFill)" /></AreaChart></ResponsiveContainer></div></section><section className="app-card network-alert-card"><div className="card-heading-row"><div><p className="card-kicker">NEEDS ATTENTION</p><h2 className="card-title">Network health</h2></div><span className="alert-count">3</span></div><div className="network-alert-row"><span className="network-alert-icon"><AlertTriangle aria-hidden="true" /></span><div><strong>2 sensors offline</strong><small>Lakeview Business Park · 11 min</small></div><button type="button" aria-label="View sensor alert" onClick={() => onNavigate("System Alerts")}><ArrowRight aria-hidden="true" /></button></div><div className="network-alert-row"><span className="network-alert-icon tone-primary"><CreditCard aria-hidden="true" /></span><div><strong>Settlement delayed</strong><small>Northstar Galleria · 25 min</small></div><button type="button" aria-label="View settlement alert" onClick={() => onNavigate("System Alerts")}><ArrowRight aria-hidden="true" /></button></div><div className="network-alert-row"><span className="network-alert-icon tone-amber"><Wifi aria-hidden="true" /></span><div><strong>Gateway reconnecting</strong><small>Cedar Point Centre · 1 hr</small></div><button type="button" aria-label="View gateway alert" onClick={() => onNavigate("System Alerts")}><ArrowRight aria-hidden="true" /></button></div><button className="text-action network-view-alerts" type="button" onClick={() => onNavigate("System Alerts")}>Review all system alerts <ArrowRight aria-hidden="true" /></button></section></div>
        <section className="app-card facilities-table-card"><div className="card-heading-row"><div><p className="card-kicker">FACILITY PERFORMANCE</p><h2 className="card-title">Top connected facilities</h2></div><button type="button" className="text-action" onClick={() => onNavigate("Facilities")}>All facilities <ArrowRight aria-hidden="true" /></button></div><FacilityTable facilities={facilities.slice(0, 4)} /></section>
      </> : null}
      {section === "Facilities" ? <section className="app-card facilities-table-card"><div className="reservation-filter-bar"><div className="search-input-wrap"><Search aria-hidden="true" /><Input aria-label="Search facilities" placeholder="Search by facility or city…" value={facilityFilter} onChange={(event) => setFacilityFilter(event.currentTarget.value)} /></div><Button variant="outline" onClick={() => downloadCsv("parkgrid-facilities-demo.csv", [["Facility", "City", "Spaces", "Occupancy", "Revenue", "Status"], ...visibleFacilities.map((facility) => [facility.name, facility.city, facility.spaces, facility.occupancy, facility.revenue, facility.status])])}><Download aria-hidden="true" />Export CSV</Button></div><FacilityTable facilities={visibleFacilities} /></section> : null}
      {section === "Operators" ? <section className="app-card operator-directory"><div className="card-heading-row"><div><p className="card-kicker">NETWORK TEAM</p><h2 className="card-title">Operator access</h2></div><span className="period-badge">{operators.length + 42} active</span></div><div className="operator-directory-list">{operators.map((name, index) => <div className="operator-directory-row" key={`${name}-${index}`}><span className="small-avatar">{name.split(" ").map((part) => part[0]).join("")}</span><div><strong>{name}</strong><small>{index === 0 ? "Facility manager · Meridian Square" : "Parking operator · Network"}</small></div><span className="operator-online"><i />Active</span><button type="button" aria-label={`Manage ${name}`} onClick={() => onNotify(`Demo operator details opened for ${name}.`)}><MoreHorizontal aria-hidden="true" /></button></div>)}</div></section> : null}
      {section === "Users" ? <section className="app-card user-directory"><div className="card-heading-row"><div><p className="card-kicker">DRIVER ACCOUNTS</p><h2 className="card-title">Recent platform users</h2></div><Button variant="outline" onClick={() => onNotify("User export prepared in demo mode.")}><Download aria-hidden="true" />Export users</Button></div><div className="user-directory-list">{[{ name: "Ananya Rao", email: "ananya.r@example.com", trips: 24, member: "Since Mar 2025" }, { name: "Dev Mehta", email: "dev.m@example.com", trips: 18, member: "Since Jul 2025" }, { name: "Sarah Thomas", email: "sarah.t@example.com", trips: 12, member: "Since Oct 2025" }, { name: "Kabir Khanna", email: "kabir.k@example.com", trips: 31, member: "Since Jan 2025" }].map((user) => <div className="operator-directory-row" key={user.email}><span className="small-avatar">{user.name.split(" ").map((part) => part[0]).join("")}</span><div><strong>{user.name}</strong><small>{user.email}</small></div><span className="user-trips"><TicketCheck aria-hidden="true" />{user.trips} trips</span><span className="user-member-date">{user.member}</span><button type="button" aria-label={`View ${user.name}`} onClick={() => onNotify(`Demo account summary opened for ${user.name}.`)}><ArrowRight aria-hidden="true" /></button></div>)}</div></section> : null}
      {section === "System Alerts" ? <SystemAlerts onNotify={onNotify} /> : null}
      <Dialog open={operatorDialogOpen} onOpenChange={setOperatorDialogOpen}><DialogContent className="operator-dialog"><DialogHeader><DialogTitle>Add an operator</DialogTitle><DialogDescription>Add a name to the local demo directory. Invitations are not sent.</DialogDescription></DialogHeader><form className="dialog-form" onSubmit={addOperator}><div className="form-field"><Label htmlFor="new-operator-name">Operator name</Label><Input id="new-operator-name" required value={operatorName} onChange={(event) => setOperatorName(event.currentTarget.value)} placeholder="e.g. Rhea Menon" /></div><DialogFooter><Button type="button" variant="outline" onClick={() => setOperatorDialogOpen(false)}>Cancel</Button><Button type="submit">Add to directory</Button></DialogFooter></form></DialogContent></Dialog>
    </div>
  );
}

function FacilityTable({ facilities }: { facilities: { name: string; city: string; spaces: number; occupancy: number; revenue: string; status: string }[] }) {
  return <div className="table-scroll-wrap"><table className="data-table facility-table"><thead><tr><th>Facility</th><th>Spaces</th><th>Occupancy</th><th>Today’s revenue</th><th>Hardware</th><th /></tr></thead><tbody>{facilities.map((facility) => <tr key={facility.name}><td><span className="facility-table-name"><span className="facility-table-icon"><Building2 aria-hidden="true" /></span><span><strong>{facility.name}</strong><small>{facility.city}</small></span></span></td><td>{facility.spaces.toLocaleString("en-IN")}</td><td><span className="occupancy-cell"><span className="progress-track"><i style={{ width: `${facility.occupancy}%` }} /></span><strong>{facility.occupancy}%</strong></span></td><td className="amount-cell">{facility.revenue}</td><td><span className={`healthy-pill ${facility.status === "Attention" ? "needs-attention-pill" : ""}`}><i />{facility.status}</span></td><td><button className="table-action-button" type="button" aria-label={`Open ${facility.name}`}><ArrowRight aria-hidden="true" /></button></td></tr>)}{facilities.length === 0 ? <tr><td className="empty-table-cell" colSpan={6}>No facilities match your search.</td></tr> : null}</tbody></table></div>;
}

function SystemAlerts({ onNotify }: { onNotify: (message: string) => void }) {
  const [resolvedIds, setResolvedIds] = useState<string[]>([]);
  const alerts = [
    { id: "a1", facility: "Lakeview Business Park", title: "Two occupancy sensors stopped reporting", category: "Hardware", severity: "High", time: "11 min ago" },
    { id: "a2", facility: "Northstar Galleria", title: "Payment settlement is delayed", category: "Payments", severity: "Medium", time: "25 min ago" },
    { id: "a3", facility: "Cedar Point Centre", title: "Floor B1 gateway is reconnecting", category: "Connectivity", severity: "Medium", time: "1 hr ago" },
  ].filter((alert) => !resolvedIds.includes(alert.id));
  return <section className="app-card system-alerts-panel"><div className="card-heading-row"><div><p className="card-kicker">OPEN NETWORK ISSUES</p><h2 className="card-title">Prioritized alerts</h2></div><Button variant="outline" onClick={() => { setResolvedIds(["a1", "a2", "a3"]); onNotify("All demo network alerts have been resolved."); }}>Resolve all</Button></div>{alerts.length ? alerts.map((alert) => <article className="system-alert-row" key={alert.id}><span className={`system-alert-severity severity-${alert.severity.toLowerCase()}`}><AlertTriangle aria-hidden="true" /></span><div className="system-alert-copy"><strong>{alert.title}</strong><p>{alert.facility} · {alert.category}</p></div><span className={`severity-badge severity-${alert.severity.toLowerCase()}`}>{alert.severity}</span><span className="alert-time">{alert.time}</span><button type="button" aria-label={`Resolve ${alert.title}`} onClick={() => { setResolvedIds((current) => [...current, alert.id]); onNotify("Demo system alert resolved."); }}><Check aria-hidden="true" /></button></article>) : <div className="all-clear-state"><CheckCircle2 aria-hidden="true" /><span>All network alerts have been resolved.</span></div>}</section>;
}