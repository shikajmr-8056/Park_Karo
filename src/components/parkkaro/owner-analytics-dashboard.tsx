"use client";

import * as React from "react";
import { ArrowRight, Building2, Layers3 } from "lucide-react";

import { buildFallbackFloorPlan } from "@/components/parkkaro/owner-slot-manager";
import { ScaledLayoutSvg } from "@/components/parkkaro/plan-my-parking";
import { getBookingsAndReceiptsServer } from "@/lib/parkkaro-api";
import type { ServerBooking, ServerPayment } from "@/lib/parkkaro-types";
import type { SavedOwnerPlanRecord } from "@/lib/owner-store";
import type { DemoLot, FloorCode, SlotVisualStatus } from "@/lib/parkkaro-data";
import { countSlots } from "@/lib/parkkaro-data";
import { cn } from "@/lib/utils";

/* ──────────────────────────────────────────────────────────────────────────
   ParkKaro Owner Analytics Dashboard
   Matches the CreatorDashboard structure & polish in ParkKaro's forest-green
   theme, using simple everyday words and ₹ earnings.
   ────────────────────────────────────────────────────────────────────────── */

export interface OwnerPlaceMetric {
  id: string;
  name: string;
  area: string;
  hue: number;
  age: number;
  baseBookings: number;
  avgPrice: number;
  growth: number;
  totalSpots: number;
  freeSpots: number;
  fillPercent: number;
  blockedSpots: number;
  busyDaysAgo: number[];
}

export interface OwnerAnalyticsDashboardProps {
  ownerName: string;
  ownerPhone: string;
  lots: DemoLot[];
  planRecords?: SavedOwnerPlanRecord[] | undefined;
  activeLotId: string;
  onSelectLot: (lotId: string) => void;
  onNavigateTab: (tab: "planner" | "bays" | "scan" | "pricing" | "property" | "devices") => void;
  className?: string | undefined;
}

const RANGES = [
  { id: "7d", label: "7D", days: 7, bucket: 1 },
  { id: "30d", label: "30D", days: 30, bucket: 1 },
  { id: "90d", label: "90D", days: 90, bucket: 3 },
  { id: "1y", label: "12M", days: 364, bucket: 7 },
] as const;

const METRICS = [
  { id: "bookings", label: "Bookings" },
  { id: "earnings", label: "Earnings" },
  { id: "hours", label: "Hours parked" },
  { id: "walkIns", label: "Spot QR" },
] as const;

type MetricId = (typeof METRICS)[number]["id"];

const SOURCES = [
  { id: "search", label: "Map search", color: "#15463b" },
  { id: "radar", label: "Spot Radar", color: "#2f7d69" },
  { id: "spotqr", label: "Spot QR scan", color: "#4da387" },
  { id: "direct", label: "Direct link", color: "#d97706" },
  { id: "repeat", label: "Repeat drivers", color: "#78b59f" },
  { id: "prebook", label: "Book for later", color: "#0f372e" },
];

const PLACE_HUES = [164, 152, 174, 142, 38, 190];
const DAYS = 730;
const PAYOUT_THRESHOLD = 5000;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Series = { bookings: number[]; earnings: number[]; hours: number[]; walkIns: number[] };

function buildPlaceSeries(p: OwnerPlaceMetric): Series {
  const R = rng(hashStr(p.id));
  const bookings: number[] = [];
  const earnings: number[] = [];
  const hours: number[] = [];
  const walkIns: number[] = [];

  for (let i = 0; i < DAYS; i++) {
    const daysAgo = DAYS - 1 - i;
    if (daysAgo > p.age) {
      bookings.push(0);
      earnings.push(0);
      hours.push(0);
      walkIns.push(0);
      continue;
    }
    const life = (p.age - daysAgo) / Math.max(1, p.age);
    const wd = new Date(Date.now() - daysAgo * 864e5).getDay();
    const weekend = wd === 0 || wd === 6 ? 1.28 : 0.96;
    let spike = 1;
    for (const f of p.busyDaysAgo) {
      const dd = f - daysAgo;
      if (dd >= 0 && dd < 4) spike += 0.75 * Math.exp(-dd * 0.65);
    }
    const bk = Math.max(
      1,
      Math.round(
        p.baseBookings *
          (1 + (p.growth - 1) * Math.pow(life, 1.2)) *
          weekend *
          spike *
          (0.76 + R() * 0.48),
      ),
    );
    const avgStay = 2.4 + R() * 1.4;
    const hrs = Math.round(bk * avgStay);
    const qrWalkIns = Math.max(0, Math.round(bk * (0.28 + R() * 0.2)));
    const earn = Math.round(bk * p.avgPrice * (0.85 + R() * 0.35));
    bookings.push(bk);
    hours.push(hrs);
    walkIns.push(qrWalkIns);
    earnings.push(earn);
  }
  return { bookings, earnings, hours, walkIns };
}

const sum = (a: number[], from: number, to: number) => {
  let s = 0;
  for (let i = Math.max(0, from); i < Math.min(a.length, to); i++) s += a[i] ?? 0;
  return s;
};

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "k" : Math.round(n).toLocaleString("en-IN");

const fmtRupee = (n: number) =>
  "₹" +
  (n >= 1e5
    ? (n / 1e5).toFixed(1) + "L"
    : n >= 1e4
      ? (n / 1e3).toFixed(1) + "k"
      : Math.round(n).toLocaleString("en-IN"));

const pct = (a: number, b: number) => (b === 0 ? (a > 0 ? 1e4 : 0) : ((a - b) / b) * 100);
const dayLabel = (daysAgo: number, long = false) =>
  new Date(Date.now() - daysAgo * 864e5).toLocaleDateString(
    "en-IN",
    long
      ? { weekday: "short", month: "short", day: "numeric" }
      : { month: "short", day: "numeric" },
  );

function useTween(target: number, ms = 620) {
  const [v, setV] = React.useState(target);
  const from = React.useRef(target);
  React.useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const f = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const cur = a + (target - a) * e;
      setV(cur);
      from.current = cur;
      if (p < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function OwnerAnalyticsDashboard({
  ownerName,
  ownerPhone,
  lots,
  planRecords = [],
  activeLotId,
  onSelectLot,
  onNavigateTab,
  className,
}: OwnerAnalyticsDashboardProps) {
  const sc = "pkod" + React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const [range, setRange] = React.useState<(typeof RANGES)[number]["id"]>("30d");
  const [metric, setMetric] = React.useState<MetricId>("earnings");
  const [compare, setCompare] = React.useState(true);
  const [focus, setFocus] = React.useState<string>("");
  const [previewFloor, setPreviewFloor] = React.useState<FloorCode>("B1");
  const [sort, setSort] = React.useState<{
    key: "bookings" | "earnings" | "fillPercent" | "hours";
    dir: number;
  }>({ key: "earnings", dir: -1 });

  const places: OwnerPlaceMetric[] = React.useMemo(
    () =>
      lots.map((lot, idx) => {
        const c = countSlots(lot.slots);
        const fillPercent =
          c.total > 0 ? Math.round(((c.occupied + c.reserved) / c.total) * 100) : 0;
        const avgPrice = Math.round(
          (lot.tariffs["two-wheeler"].baseAmount + lot.tariffs["four-wheeler"].baseAmount) / 2,
        );
        return {
          id: lot.id,
          name: lot.name,
          area: lot.area,
          hue: PLACE_HUES[idx % PLACE_HUES.length] ?? 164,
          age: 145 - idx * 24,
          baseBookings: 14 + (idx % 3) * 5,
          avgPrice: Math.max(30, avgPrice),
          growth: 1.55 + (idx % 2) * 0.25,
          totalSpots: c.total,
          freeSpots: c.available,
          fillPercent,
          blockedSpots: c.blocked,
          busyDaysAgo: idx === 0 ? [4, 18, 42] : [9, 31],
        };
      }),
    [lots],
  );

  const series = React.useMemo(() => {
    const out: Record<string, Series> = {};
    places.forEach((p) => {
      out[p.id] = buildPlaceSeries(p);
    });
    return out;
  }, [places]);

  const R = RANGES.find((r) => r.id === range) ?? RANGES[1];
  const activePlaces = focus ? places.filter((p) => p.id === focus) : places;

  const agg = React.useMemo(() => {
    const out: Series = {
      bookings: new Array(DAYS).fill(0),
      earnings: new Array(DAYS).fill(0),
      hours: new Array(DAYS).fill(0),
      walkIns: new Array(DAYS).fill(0),
    };
    for (const p of activePlaces) {
      const s = series[p.id];
      if (!s) continue;
      for (let i = 0; i < DAYS; i++) {
        out.bookings[i] = (out.bookings[i] ?? 0) + (s.bookings[i] ?? 0);
        out.earnings[i] = (out.earnings[i] ?? 0) + (s.earnings[i] ?? 0);
        out.hours[i] = (out.hours[i] ?? 0) + (s.hours[i] ?? 0);
        out.walkIns[i] = (out.walkIns[i] ?? 0) + (s.walkIns[i] ?? 0);
      }
    }
    return out;
  }, [activePlaces, series]);

  const cur = (k: MetricId) => sum(agg[k], DAYS - R.days, DAYS);
  const prev = (k: MetricId) => sum(agg[k], DAYS - 2 * R.days, DAYS - R.days);

  const totals = {
    bookings: cur("bookings"),
    earnings: cur("earnings"),
    hours: cur("hours"),
    walkIns: cur("walkIns"),
  };
  const prevTotals = {
    bookings: prev("bookings"),
    earnings: prev("earnings"),
    hours: prev("hours"),
    walkIns: prev("walkIns"),
  };

  const totalSpotsAll = activePlaces.reduce((acc, p) => acc + p.totalSpots, 0);
  const freeSpotsAll = activePlaces.reduce((acc, p) => acc + p.freeSpots, 0);
  const filledPct =
    totalSpotsAll > 0 ? Math.round(((totalSpotsAll - freeSpotsAll) / totalSpotsAll) * 100) : 0;

  const buckets = React.useMemo(() => {
    const n = Math.ceil(R.days / R.bucket);
    const curB: number[] = [];
    const prevB: number[] = [];
    const labels: number[] = [];
    for (let b = 0; b < n; b++) {
      const end = DAYS - (n - 1 - b) * R.bucket;
      const start = end - R.bucket;
      curB.push(sum(agg[metric], start, end));
      prevB.push(sum(agg[metric], start - R.days, end - R.days));
      labels.push(DAYS - end);
    }
    return { cur: curB, prev: prevB, labels };
  }, [agg, metric, R]);

  const notes = React.useMemo(() => {
    const out: { daysAgo: number; text: string; hue: number }[] = [];
    for (const p of activePlaces) {
      for (const f of p.busyDaysAgo) {
        if (f < R.days) out.push({ daysAgo: f, text: `${p.name} busy day`, hue: p.hue });
      }
    }
    return out.sort((a, b) => b.daysAgo - a.daysAgo).slice(0, 5);
  }, [activePlaces, R]);

  const rows = places.map((p) => {
    const s = series[p.id]!;
    const bk = sum(s.bookings, DAYS - R.days, DAYS);
    const pbk = sum(s.bookings, DAYS - 2 * R.days, DAYS - R.days);
    const earn = sum(s.earnings, DAYS - R.days, DAYS);
    const hrs = sum(s.hours, DAYS - R.days, DAYS);
    const spark: number[] = [];
    const sb = Math.max(1, Math.round(R.days / 16));
    for (let i = DAYS - R.days; i < DAYS; i += sb) spark.push(sum(s.bookings, i, i + sb));
    return {
      p,
      bookings: bk,
      earnings: earn,
      hours: hrs,
      fillPercent: p.fillPercent,
      delta: pct(bk, pbk),
      spark,
    };
  });

  const sorted = rows.slice().sort((a, b) => (a[sort.key] - b[sort.key]) * sort.dir);
  const rankByEarn = rows.slice().sort((a, b) => b.earnings - a.earnings).map((r) => r.p.id);

  // Funnel: driver journey
  const viewsEst = Math.round(totals.bookings * 3.1);
  const funnel = [
    { l: "Opened place", v: viewsEst },
    { l: "Checked free spots", v: Math.round(viewsEst * 0.64) },
    { l: "Started payment", v: Math.round(totals.bookings * 1.18) },
    { l: "Got Pass QR", v: totals.bookings },
  ];

  // Traffic sources
  const srcShares = React.useMemo(() => {
    const r = rng(hashStr(focus + range));
    const base = [0.3, 0.21, 0.18, 0.12, 0.11, 0.08].map((x) => x * (0.8 + r() * 0.4));
    const t = base.reduce((a, b) => a + b, 0);
    return base.map((x) => x / t);
  }, [focus, range]);

  // 26-week heatmap of bookings
  const heat = React.useMemo(() => {
    const weeks = 26;
    const today = new Date().getDay();
    const cells: { v: number; daysAgo: number }[][] = [];
    for (let w = 0; w < weeks; w++) {
      const col: { v: number; daysAgo: number }[] = [];
      for (let d = 0; d < 7; d++) {
        const daysAgo = (weeks - 1 - w) * 7 + (today - d);
        col.push({ v: daysAgo >= 0 ? (agg.bookings[DAYS - 1 - daysAgo] ?? 0) : -1, daysAgo });
      }
      cells.push(col);
    }
    const max = Math.max(1, ...cells.flat().map((c) => c.v));
    return { cells, max };
  }, [agg]);

  // Payout this month
  const unpaid = sum(agg.earnings, DAYS - new Date().getDate(), DAYS);
  const history = React.useMemo(() => {
    const out: { label: string; amount: number }[] = [];
    const now = new Date();
    for (let m = 4; m >= 1; m--) {
      const start = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - m + 1, 1);
      const a = Math.round((now.getTime() - start.getTime()) / 864e5);
      const b = Math.round((now.getTime() - end.getTime()) / 864e5);
      const amount = sum(agg.earnings, DAYS - a, DAYS - b);
      if (amount > 0) {
        out.push({
          label: start.toLocaleDateString("en-IN", { month: "short" }),
          amount,
        });
      }
    }
    return out.reverse();
  }, [agg]);

  const lifetimeEarn = places.reduce((acc, p) => acc + sum(series[p.id]?.earnings ?? [], 0, DAYS), 0);
  const focusPlace = places.find((p) => p.id === focus);

  // Real-time scaled layout preview for the currently selected site inside "Your places"
  const layoutLot =
    lots.find((l) => l.id === (focus || activeLotId)) ?? lots[0];
  const layoutFloor: FloorCode =
    layoutLot && layoutLot.floors.includes(previewFloor)
      ? previewFloor
      : layoutLot?.floors[0] ?? "B1";
  const layoutPlanRecord = layoutLot
    ? planRecords.find((r) => r.lotId === layoutLot.id)
    : undefined;
  const activeSavedFloorPlan = layoutPlanRecord?.floorPlans.find(
    (fp) => fp.floor === layoutFloor,
  );
  const liveFloorPlan = React.useMemo(() => {
    if (!layoutLot) return null;
    return activeSavedFloorPlan ?? buildFallbackFloorPlan(layoutLot, layoutFloor);
  }, [layoutLot?.id, layoutLot?.twoWheelerPercent, layoutFloor, activeSavedFloorPlan]);

  const liveSpotStatuses = React.useMemo(() => {
    const map: Record<string, SlotVisualStatus> = {};
    if (!layoutLot || !liveFloorPlan) return map;
    const floorSlots = layoutLot.slots.filter((s) => s.floor === layoutFloor);
    for (const spot of liveFloorPlan.chosenLayout.spots) {
      const fullCode = `${layoutFloor}-${spot.code}`;
      const match =
        floorSlots.find((s) => s.bayNumber === fullCode) ??
        floorSlots.find((s) => s.bayNumber.endsWith(`-${spot.code}`));
      map[spot.code] = match?.status ?? "available";
    }
    return map;
  }, [layoutLot, liveFloorPlan, layoutFloor]);

  const liveLayoutCounts = React.useMemo(() => {
    const counts = { available: 0, occupied: 0, reserved: 0, blocked: 0 };
    if (!liveFloorPlan) return counts;
    for (const spot of liveFloorPlan.chosenLayout.spots) {
      const st = liveSpotStatuses[spot.code] ?? "available";
      counts[st] += 1;
    }
    return counts;
  }, [liveFloorPlan, liveSpotStatuses]);

  // Scoped ParkKaro forest-green theme variables
  const css = `
.${sc}{
  --bg:#f4f8f6;
  --card:#ffffff;
  --card2:#edf4f0;
  --bd:#d9e6e1;
  --bd2:#bfd4cc;
  --tx:#102923;
  --tx2:#48635c;
  --tx3:#68827b;
  --hv:rgba(21,70,59,.05);
  --grid:rgba(21,70,59,.08);
  --acc:#15463b;
  --acc-mid:#2f7d69;
  --acc2:rgba(21,70,59,.11);
  --good:#1b7e58;
  --bad:#b9382c;
  --shadow:0 1px 2px rgba(16,41,35,.04),0 8px 24px -12px rgba(16,41,35,.10);
  color:var(--tx);
}
@keyframes ${sc}-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes ${sc}-ping{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.5);opacity:0}}
@keyframes ${sc}-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes ${sc}-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.${sc} .pk-in{animation:${sc}-in .38s cubic-bezier(.2,.8,.2,1) both}
.${sc} .pk-ping{animation:${sc}-ping 1.6s cubic-bezier(0,0,.2,1) infinite}
.${sc} .pk-grow{transform-origin:0 50%;animation:${sc}-grow .65s cubic-bezier(.2,.8,.2,1) both}
@media (prefers-reduced-motion: reduce){.${sc} *{animation-duration:1ms!important;transition-duration:1ms!important}}
`;

  const deltaOf = (k: MetricId) => pct(totals[k], prevTotals[k]);

  return (
    <div
      className={cn(sc, "relative w-full overflow-hidden rounded-3xl border", className)}
      style={{ background: "var(--bg)", borderColor: "var(--bd)" }}
    >
      <style>{css}</style>

      {/* Top Bar */}
      <div
        className="flex flex-wrap items-center gap-3 border-b bg-white/80 px-4 py-3.5 sm:px-6"
        style={{ borderColor: "var(--bd)" }}
      >
        <div className="mr-auto flex min-w-0 items-center gap-3">
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold text-white"
            style={{
              background: "linear-gradient(135deg, #2f7d69, #15463b)",
              boxShadow: "0 0 0 2px #fff, 0 0 0 4px rgba(21,70,59,0.14)",
            }}
          >
            {ownerName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[15px] font-bold tracking-tight">{ownerName}</span>
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{ background: "var(--acc2)", color: "var(--acc)" }}
              >
                Owner
              </span>
              <span className="rounded-full border border-slot-reserved/35 bg-slot-reserved-bg px-2 py-0.5 text-[10px] font-semibold text-slot-reserved">
                Sample data
              </span>
            </div>
            <div className="truncate text-[12px]" style={{ color: "var(--tx3)" }}>
              {ownerPhone} · {places.length} {places.length === 1 ? "place" : "places"} ·{" "}
              {fmtRupee(lifetimeEarn)} earned all-time
            </div>
          </div>
        </div>

        {focusPlace && (
          <button
            type="button"
            onClick={() => setFocus("")}
            className="pk-in flex h-8 items-center gap-2 rounded-full border bg-white pl-2 pr-2.5 text-xs font-semibold hover:bg-pk-pale/40 cursor-pointer"
            style={{ borderColor: "var(--bd2)" }}
          >
            <PlaceTile name={focusPlace.name} size={18} />
            {focusPlace.name}
            <span className="text-pk-muted">✕</span>
          </button>
        )}

        <div
          className="flex rounded-xl border p-0.5"
          style={{ borderColor: "var(--bd)", background: "var(--card2)" }}
        >
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className="h-7 rounded-lg px-3 text-xs font-semibold transition cursor-pointer"
              style={
                range === r.id
                  ? {
                      background: "#15463b",
                      color: "#fff",
                    }
                  : { color: "var(--tx2)" }
              }
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 p-4 sm:p-6">
        {/* 5 KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {METRICS.map((m, i) => (
            <KpiCard
              key={m.id}
              label={m.label}
              value={totals[m.id]}
              money={m.id === "earnings"}
              delta={deltaOf(m.id)}
              spark={(() => {
                const n = Math.min(18, R.days);
                const step = R.days / n;
                const out: number[] = [];
                for (let k = 0; k < n; k++) {
                  out.push(
                    sum(
                      agg[m.id],
                      Math.round(DAYS - R.days + k * step),
                      Math.round(DAYS - R.days + (k + 1) * step),
                    ),
                  );
                }
                return out;
              })()}
              active={metric === m.id}
              onClick={() => setMetric(m.id)}
              delay={i * 35}
            />
          ))}

          {/* Spots filled Ring gauge */}
          <div
            className="col-span-2 flex flex-col justify-between rounded-2xl border p-4 lg:col-span-1"
            style={{ background: "var(--card)", borderColor: "var(--bd)", boxShadow: "var(--shadow)" }}
          >
            <div className="text-xs font-semibold" style={{ color: "var(--tx2)" }}>
              Spots filled
            </div>
            <div className="mt-1 flex items-end justify-between gap-2">
              <TweenNum
                value={filledPct}
                format={(n) => `${Math.round(n)}%`}
                className="text-2xl font-bold tracking-tight"
              />
              <Ring value={filledPct / 100} />
            </div>
            <div className="mt-1 text-[11px] font-medium" style={{ color: "var(--tx3)" }}>
              {freeSpotsAll} of {totalSpotsAll} free now
            </div>
          </div>
        </div>

        {/* Main scrubbing chart + Live feed */}
        <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
          <Panel>
            <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
              <div className="mr-auto">
                <div className="text-sm font-bold">
                  {METRICS.find((m) => m.id === metric)?.label} over time
                </div>
                <div className="text-xs" style={{ color: "var(--tx3)" }}>
                  {focusPlace ? focusPlace.name : "All places"} ·{" "}
                  {R.bucket > 1 ? `${R.bucket}-day steps` : "daily"}
                </div>
              </div>
              <label
                className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                style={{ color: "var(--tx2)" }}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={compare}
                  onClick={() => setCompare((c) => !c)}
                  className="relative h-[18px] w-[30px] rounded-full transition-colors cursor-pointer"
                  style={{ background: compare ? "var(--acc)" : "var(--bd2)" }}
                >
                  <span
                    className="absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-all"
                    style={{ left: compare ? 14 : 2 }}
                  />
                </button>
                Previous period
              </label>
            </div>

            <MainChart
              cur={buckets.cur}
              prev={compare ? buckets.prev : null}
              labels={buckets.labels}
              bucket={R.bucket}
              money={metric === "earnings"}
              notes={notes}
              keyId={range + metric + focus}
              sc={sc}
            />
          </Panel>

          <LiveActivityFeed places={activePlaces.length ? activePlaces : places} sc={sc} />
        </div>

        {/* Funnel / Where drivers come from / 26-week Heatmap */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Booking steps" sub="How drivers go from viewing to QR pass">
            <div className="flex flex-col gap-3 px-5 pb-5 pt-1">
              {funnel.map((f, i) => {
                const baseVal = funnel[0]?.v ?? 0;
                const w = baseVal ? f.v / baseVal : 0;
                const prevVal = i > 0 ? (funnel[i - 1]?.v ?? 1) : 1;
                const drop = i ? (1 - f.v / Math.max(1, prevVal)) * 100 : 0;
                return (
                  <div key={f.l}>
                    <div className="mb-1.5 flex items-baseline justify-between text-xs">
                      <span style={{ color: "var(--tx2)" }}>{f.l}</span>
                      <span className="font-semibold tabular-nums">
                        {fmt(f.v)}
                        {i > 0 && (
                          <span className="ml-2 text-[10.5px]" style={{ color: "var(--tx3)" }}>
                            −{Math.max(0, drop).toFixed(0)}%
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-[22px] overflow-hidden rounded-md" style={{ background: "var(--card2)" }}>
                      <div
                        key={range + focus}
                        className="pk-grow h-full rounded-md"
                        style={{
                          width: `${Math.max(4, w * 100)}%`,
                          animationDelay: `${i * 70}ms`,
                          background: `linear-gradient(90deg, #15463b, #2f7d69)`,
                          opacity: 1 - i * 0.14,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel title="Where drivers come from" sub="How people find your spots">
            <SourcesDonut shares={srcShares} total={totals.bookings} keyId={range + focus} />
          </Panel>

          <Panel title="Booking activity" sub="Last 26 weeks">
            <ActivityHeatmap heat={heat} />
          </Panel>
        </div>

        {/* Your Places (live site layout + site switcher + rankings) + Payout Card */}
        <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
          <Panel
            title="Your places"
            sub="Switch between your sites to view live spot layout and stats"
          >
            {/* Multi-site switcher pills */}
            <div className="flex flex-wrap items-center gap-1.5 px-5 pb-3">
              {lots.map((lot) => {
                const isSelected = layoutLot?.id === lot.id;
                const c = countSlots(lot.slots);
                return (
                  <button
                    key={lot.id}
                    type="button"
                    onClick={() => {
                      setFocus(lot.id);
                      onSelectLot(lot.id);
                      setPreviewFloor(lot.floors[0] ?? "B1");
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                      isSelected
                        ? "bg-pk-green-dark text-white"
                        : "border border-pk-line bg-pk-canvas text-pk-ink hover:bg-pk-pale/70",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        isSelected ? "bg-pk-lime" : "bg-slot-available",
                      )}
                    />
                    {lot.name}
                    <span className={cn("text-[10.5px]", isSelected ? "text-white/80" : "text-pk-muted")}>
                      {c.available} free
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Real-time scaled site layout */}
            {layoutLot && liveFloorPlan && (
              <div className="mx-5 mb-4 rounded-2xl border border-pk-line bg-pk-canvas/60 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-pk-ink">
                      {layoutLot.name} — live layout
                    </span>
                    <div className="flex items-center gap-1">
                      {layoutLot.floors.map((floor) => (
                        <button
                          key={floor}
                          type="button"
                          onClick={() => setPreviewFloor(floor)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                            layoutFloor === floor
                              ? "bg-pk-green-dark text-white"
                              : "border border-pk-line bg-white text-pk-muted hover:text-pk-ink",
                          )}
                        >
                          <Layers3 className="h-3 w-3" /> {floor}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigateTab("bays")}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-pk-green-dark hover:underline cursor-pointer"
                  >
                    Manage spots <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Live status pills */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  {(
                    [
                      { label: "Free", val: liveLayoutCounts.available, cls: "bg-slot-available-bg text-slot-available" },
                      { label: "Taken", val: liveLayoutCounts.occupied, cls: "bg-slot-occupied-bg text-slot-occupied" },
                      { label: "Booked", val: liveLayoutCounts.reserved, cls: "bg-slot-reserved-bg text-slot-reserved" },
                      { label: "Not in use", val: liveLayoutCounts.blocked, cls: "bg-slot-blocked-bg text-slot-blocked" },
                    ] as const
                  ).map((chip) => (
                    <div key={chip.label} className={cn("rounded-xl px-2 py-1", chip.cls)}>
                      <span className="text-sm font-bold tabular-nums">{chip.val}</span>{" "}
                      <span className="text-[10.5px] font-semibold">{chip.label}</span>
                    </div>
                  ))}
                </div>

                <div className="aspect-[16/9] sm:aspect-[21/10] w-full">
                  <ScaledLayoutSvg
                    boundary={liveFloorPlan.boundary}
                    gates={liveFloorPlan.gates}
                    blockedZones={liveFloorPlan.blockedZones}
                    lanes={liveFloorPlan.chosenLayout.lanes}
                    spots={liveFloorPlan.chosenLayout.spots}
                    spotStatuses={liveSpotStatuses}
                    onSelectSpot={() => onNavigateTab("bays")}
                  />
                </div>
              </div>
            )}

            <div className="overflow-x-auto border-t border-pk-line pt-2">
              <table className="w-full min-w-[600px] border-collapse text-xs">
                <thead>
                  <tr
                    className="text-left text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--tx3)" }}
                  >
                    <th className="py-2 pl-5 pr-2">#</th>
                    <th className="px-2 py-2">Place</th>
                    {(
                      [
                        ["bookings", "Bookings"],
                        ["fillPercent", "Filled"],
                        ["hours", "Hours"],
                        ["earnings", "Earned"],
                      ] as const
                    ).map(([k, l]) => (
                      <th key={k} className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : -1 }))
                          }
                          className="inline-flex items-center gap-1 uppercase cursor-pointer"
                          style={{ color: sort.key === k ? "var(--tx)" : undefined }}
                        >
                          {l}
                          <span className="text-[9px]">
                            {sort.key === k ? (sort.dir < 0 ? "▼" : "▲") : ""}
                          </span>
                        </button>
                      </th>
                    ))}
                    <th className="py-2 pl-2 pr-5 text-right">Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => {
                    const rank = rankByEarn.indexOf(r.p.id) + 1;
                    const isFocused = focus === r.p.id || (!focus && activeLotId === r.p.id);
                    return (
                      <tr
                        key={r.p.id}
                        onClick={() => {
                          setFocus(focus === r.p.id ? "" : r.p.id);
                          onSelectLot(r.p.id);
                          const match = lots.find((l) => l.id === r.p.id);
                          if (match) setPreviewFloor(match.floors[0] ?? "B1");
                        }}
                        className="cursor-pointer border-t transition-colors hover:bg-[var(--hv)]"
                        style={{
                          borderColor: "var(--bd)",
                          background: isFocused ? "rgba(21,70,59,0.06)" : undefined,
                        }}
                      >
                        <td className="py-3 pl-5 pr-2 font-semibold tabular-nums" style={{ color: "var(--tx3)" }}>
                          {rank}
                        </td>
                        <td className="px-2 py-3">
                          <div className="flex items-center gap-2.5">
                            <PlaceTile name={r.p.name} size={30} />
                            <div className="min-w-0 leading-tight">
                              <div className="font-bold text-pk-ink">{r.p.name}</div>
                              <div className="text-[11px]" style={{ color: "var(--tx3)" }}>
                                {r.p.area} · {r.p.freeSpots}/{r.p.totalSpots} free
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-3 text-right">
                          <div className="font-bold tabular-nums">{fmt(r.bookings)}</div>
                          <div
                            className="text-[10.5px] font-semibold tabular-nums"
                            style={{ color: r.delta >= 0 ? "var(--good)" : "var(--bad)" }}
                          >
                            {r.delta >= 0 ? "+" : ""}
                            {Math.abs(r.delta) > 999 ? "new" : `${r.delta.toFixed(0)}%`}
                          </div>
                        </td>
                        <td className="px-2 py-3 text-right">
                          <div className="ml-auto flex w-20 items-center justify-end gap-1.5">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-pk-pale">
                              <div
                                className="h-full rounded-full bg-pk-green-dark"
                                style={{ width: `${Math.min(100, r.fillPercent)}%` }}
                              />
                            </div>
                            <span className="w-8 font-semibold tabular-nums">{r.fillPercent}%</span>
                          </div>
                        </td>
                        <td className="px-2 py-3 text-right font-medium tabular-nums">
                          {fmt(r.hours)}h
                        </td>
                        <td className="px-2 py-3 text-right font-bold tabular-nums text-pk-green-dark">
                          {fmtRupee(r.earnings)}
                        </td>
                        <td className="py-3 pl-2 pr-5">
                          <div className="flex justify-end">
                            <Spark data={r.spark} w={76} h={22} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <PayoutCard
            unpaid={unpaid}
            threshold={PAYOUT_THRESHOLD}
            earnings={totals.earnings}
            history={history}
          />
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── Sub-components ─────────────────────────── */

function Panel({
  title,
  sub,
  children,
}: {
  title?: string | undefined;
  sub?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-w-0 overflow-hidden rounded-2xl border"
      style={{ background: "var(--card)", borderColor: "var(--bd)", boxShadow: "var(--shadow)" }}
    >
      {title && (
        <div className="px-5 pb-2 pt-4">
          <div className="text-sm font-bold">{title}</div>
          {sub && (
            <div className="text-[11.5px]" style={{ color: "var(--tx3)" }}>
              {sub}
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function TweenNum({
  value,
  format,
  className,
}: {
  value: number;
  format: (n: number) => string;
  className?: string | undefined;
}) {
  const v = useTween(value);
  return <span className={cn("tabular-nums", className)}>{format(v)}</span>;
}

function Delta({ v }: { v: number }) {
  const up = v >= 0;
  return (
    <div
      className="mt-1 flex items-center gap-1 text-[11px] font-semibold"
      style={{ color: up ? "var(--good)" : "var(--bad)" }}
    >
      <svg width="9" height="9" viewBox="0 0 10 10" style={{ transform: up ? undefined : "rotate(180deg)" }}>
        <path d="M5 1l4 6H1z" fill="currentColor" />
      </svg>
      {Math.abs(v) > 999 ? "new" : `${Math.abs(v).toFixed(1)}%`}
      <span className="font-normal" style={{ color: "var(--tx3)" }}>
        vs prev.
      </span>
    </div>
  );
}

function KpiCard({
  label,
  value,
  money,
  delta,
  spark,
  active,
  onClick,
  delay,
}: {
  label: string;
  value: number;
  money: boolean;
  delta: number;
  spark: number[];
  active: boolean;
  onClick: () => void;
  delay: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="pk-in group relative overflow-hidden rounded-2xl border p-4 text-left outline-none transition-all hover:-translate-y-px cursor-pointer"
      style={{
        animationDelay: `${delay}ms`,
        background: "var(--card)",
        borderColor: active ? "#15463b" : "var(--bd)",
        boxShadow: active ? "0 0 0 3px rgba(21,70,59,0.12), var(--shadow)" : "var(--shadow)",
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold" style={{ color: "var(--tx2)" }}>
          {label}
        </span>
        {active && <span className="h-1.5 w-1.5 rounded-full bg-pk-green-dark" />}
      </div>
      <TweenNum
        value={value}
        format={(n) => (money ? fmtRupee(n) : fmt(n))}
        className="mt-1 block text-2xl font-bold tracking-tight"
      />
      <Delta v={delta} />
      <div className="pointer-events-none absolute bottom-0 right-0 hidden opacity-75 sm:block">
        <Spark data={spark} w={84} h={30} fill />
      </div>
    </button>
  );
}

function Spark({
  data,
  w,
  h,
  fill,
}: {
  data: number[];
  w: number;
  h: number;
  fill?: boolean | undefined;
}) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  if (data.length < 2) return <svg width={w} height={h} />;
  const mx = Math.max(...data) || 1;
  const pts: [number, number][] = data.map((v, i) => [
    (i / (data.length - 1)) * w,
    h - 3 - (v / mx) * (h - 6),
  ]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} className="overflow-visible">
      {fill && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2f7d69" stopOpacity={0.28} />
              <stop offset="1" stopColor="#2f7d69" stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={`${d} L${w} ${h} L0 ${h}Z`} fill={`url(#${id})`} />
        </>
      )}
      <path d={d} fill="none" stroke="#15463b" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Ring({ value }: { value: number }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const v = useTween(value);
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" className="-rotate-90">
      <circle cx="21" cy="21" r={r} fill="none" strokeWidth="5" stroke="#e5efe9" />
      <circle
        cx="21"
        cy="21"
        r={r}
        fill="none"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - v)}
        stroke="#15463b"
      />
    </svg>
  );
}

function MainChart({
  cur,
  prev,
  labels,
  bucket,
  money,
  notes,
  keyId,
  sc,
}: {
  cur: number[];
  prev: number[] | null;
  labels: number[];
  bucket: number;
  money: boolean;
  notes: { daysAgo: number; text: string; hue: number }[];
  keyId: string;
  sc: string;
}) {
  const wrap = React.useRef<HTMLDivElement | null>(null);
  const [W, setW] = React.useState(680);
  const [hi, setHi] = React.useState(-1);

  React.useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 250;
  const pl = 48;
  const pr = 16;
  const pt = 18;
  const pb = 28;
  const iw = Math.max(10, W - pl - pr);
  const ih = H - pt - pb;
  const all = cur.concat(prev ?? []);
  const rawMax = Math.max(1, ...all);
  const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const max = Math.ceil(rawMax / (mag / 2)) * (mag / 2);
  const n = cur.length;
  const X = (i: number) => pl + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const Y = (v: number) => pt + ih - (v / max) * ih;
  const smooth = (vals: number[]) => {
    const p: [number, number][] = vals.map((v, i) => [X(i), Y(v)]);
    let d = `M${p[0]![0]},${p[0]![1]}`;
    for (let i = 1; i < p.length; i++) {
      const [x0, y0] = p[i - 1]!;
      const [x1, y1] = p[i]!;
      const cx = (x0 + x1) / 2;
      d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    }
    return d;
  };
  const curD = smooth(cur);
  const prevD = prev ? smooth(prev) : "";
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const xTicks = Math.min(W < 520 ? 3 : 6, n);
  const gid = `${sc}-mc`;
  const val = (v: number) => (money ? fmtRupee(v) : fmt(v));

  const onMove = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = e.clientX - r.left;
    const i = Math.round(((x - pl) / iw) * (n - 1));
    setHi(Math.max(0, Math.min(n - 1, i)));
  };

  const bucketToIdx = (daysAgo: number) => {
    for (let i = 0; i < n; i++) {
      if ((labels[i] ?? 0) <= daysAgo && daysAgo < (labels[i] ?? 0) + bucket) return i;
    }
    return -1;
  };

  return (
    <div ref={wrap} className="relative px-1 pb-2">
      <svg
        width={W}
        height={H}
        className="block touch-none select-none"
        onPointerMove={onMove}
        onPointerLeave={() => setHi(-1)}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2f7d69" stopOpacity={0.28} />
            <stop offset="1" stopColor="#2f7d69" stopOpacity={0} />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={pl}
              x2={W - pr}
              y1={Y(t)}
              y2={Y(t)}
              stroke="var(--grid)"
              strokeDasharray={i ? "2 4" : undefined}
            />
            <text
              x={pl - 8}
              y={Y(t) + 3.5}
              textAnchor="end"
              fontSize="10.5"
              fill="var(--tx3)"
            >
              {money ? (t >= 1000 ? `₹${(t / 1000).toFixed(1)}k` : `₹${Math.round(t)}`) : fmt(t)}
            </text>
          </g>
        ))}
        {Array.from({ length: xTicks }, (_, k) => {
          const i = Math.round((k / Math.max(1, xTicks - 1)) * (n - 1));
          const lbl = labels[i] ?? 0;
          return (
            <text
              key={k}
              x={X(i)}
              y={H - 8}
              textAnchor={k === 0 ? "start" : k === xTicks - 1 ? "end" : "middle"}
              fontSize="10.5"
              fill="var(--tx3)"
            >
              {lbl === 0 ? "Today" : dayLabel(lbl)}
            </text>
          );
        })}
        {notes.map((nt, k) => {
          const i = bucketToIdx(nt.daysAgo);
          if (i < 0) return null;
          return (
            <g key={k}>
              <line
                x1={X(i)}
                x2={X(i)}
                y1={pt}
                y2={pt + ih}
                stroke="#d97706"
                strokeOpacity={0.45}
                strokeDasharray="2 3"
              />
              <circle cx={X(i)} cy={pt + 2} r="3.5" fill="#d97706" />
            </g>
          );
        })}
        <g key={keyId}>
          {prev && (
            <path
              d={prevD}
              fill="none"
              stroke="#68827b"
              strokeOpacity={0.6}
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          )}
          <path d={`${curD} L${X(n - 1)},${pt + ih} L${X(0)},${pt + ih}Z`} fill={`url(#${gid})`} />
          <path
            d={curD}
            fill="none"
            stroke="#15463b"
            strokeWidth="2.4"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            style={{ animation: `${sc}-draw .8s cubic-bezier(.3,.7,.2,1) both` }}
          />
          <circle cx={X(n - 1)} cy={Y(cur[n - 1] ?? 0)} r="4" fill="#15463b" />
          <circle
            cx={X(n - 1)}
            cy={Y(cur[n - 1] ?? 0)}
            r="4"
            className="pk-ping"
            fill="#2f7d69"
            style={{ transformOrigin: `${X(n - 1)}px ${Y(cur[n - 1] ?? 0)}px` }}
          />
        </g>
        {hi >= 0 && (
          <g>
            <line x1={X(hi)} x2={X(hi)} y1={pt} y2={pt + ih} stroke="var(--bd2)" />
            {prev && (
              <circle
                cx={X(hi)}
                cy={Y(prev[hi] ?? 0)}
                r="3.5"
                fill="#fff"
                stroke="#68827b"
                strokeWidth="2"
              />
            )}
            <circle
              cx={X(hi)}
              cy={Y(cur[hi] ?? 0)}
              r="5"
              fill="#fff"
              stroke="#15463b"
              strokeWidth="2.5"
            />
          </g>
        )}
      </svg>

      {hi >= 0 && (() => {
        const flip = X(hi) > W - 205;
        const left = flip ? Math.max(8, X(hi) - 196) : Math.min(X(hi) + 12, W - 196);
        const d = prev ? pct(cur[hi] ?? 0, prev[hi] ?? 0) : 0;
        const lbl = labels[hi] ?? 0;
        const nt = notes.filter((x) => bucketToIdx(x.daysAgo) === hi);
        return (
          <div
            className="pointer-events-none absolute top-3 w-[184px] rounded-xl border bg-white p-2.5 text-xs shadow-lg"
            style={{ left, borderColor: "var(--bd2)" }}
          >
            <div className="text-[11px]" style={{ color: "var(--tx3)" }}>
              {bucket > 1 ? `${dayLabel(lbl + bucket - 1)} – ${dayLabel(lbl)}` : dayLabel(lbl, true)}
            </div>
            <div className="mt-1 flex justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-pk-green-dark" />
                This period
              </span>
              <span className="font-bold tabular-nums">{val(cur[hi] ?? 0)}</span>
            </div>
            {prev && (
              <div className="mt-0.5 flex justify-between" style={{ color: "var(--tx2)" }}>
                <span>Previous</span>
                <span className="tabular-nums">{val(prev[hi] ?? 0)}</span>
              </div>
            )}
            {prev && (
              <div
                className="mt-1 text-[11px] font-semibold"
                style={{ color: d >= 0 ? "var(--good)" : "var(--bad)" }}
              >
                {d >= 0 ? "▲" : "▼"} {Math.abs(d) > 999 ? "new" : `${Math.abs(d).toFixed(0)}%`}
              </div>
            )}
            {nt.map((x, k) => (
              <div
                key={k}
                className="mt-1.5 border-t pt-1.5 text-[11px] font-medium text-slot-reserved"
                style={{ borderColor: "var(--bd)" }}
              >
                {x.text}
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}

function LiveActivityFeed({ places, sc }: { places: OwnerPlaceMetric[]; sc: string }) {
  type RealEvent = {
    id: string;
    placeName: string;
    bay: string;
    text: string;
    timeIso: string;
    kind: "entry" | "exit" | "book" | "pay" | "refund";
  };

  const [events, setEvents] = React.useState<RealEvent[]>([]);
  const [activeCount, setActiveCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);

  const placeIds = React.useMemo(() => new Set(places.map((p) => p.id)), [places]);

  React.useEffect(() => {
    let alive = true;
    const loadRealEvents = async () => {
      try {
        const data = await getBookingsAndReceiptsServer();
        if (!alive) return;

        // Filter to the owner's selected places (if they match server places), else show all real server activity
        const hasScopedBooking = data.bookings.some((b: ServerBooking) => placeIds.has(b.lotId));
        const relevantBookings = hasScopedBooking
          ? data.bookings.filter((b: ServerBooking) => placeIds.has(b.lotId))
          : data.bookings;
        const relevantIds = new Set(relevantBookings.map((b: ServerBooking) => b.id));
        const relevantPayments = data.payments.filter((p: ServerPayment) =>
          relevantIds.has(p.bookingId),
        );

        const feed: RealEvent[] = [];
        for (const b of relevantBookings) {
          if (b.exitScannedAtIso) {
            feed.push({
              id: `exit-${b.id}`,
              placeName: b.lotName,
              bay: b.bayNumber,
              text: "exited",
              timeIso: b.exitScannedAtIso,
              kind: "exit",
            });
          }
          if (b.entryScannedAtIso) {
            feed.push({
              id: `entry-${b.id}`,
              placeName: b.lotName,
              bay: b.bayNumber,
              text: "entered",
              timeIso: b.entryScannedAtIso,
              kind: "entry",
            });
          }
          if (b.status === "confirmed" || b.status === "parked") {
            feed.push({
              id: `book-${b.id}`,
              placeName: b.lotName,
              bay: b.bayNumber,
              text: b.mode === "later" ? "pre-booked" : "booked",
              timeIso: b.createdAtIso,
              kind: "book",
            });
          }
        }
        for (const p of relevantPayments) {
          if (p.status === "paid") {
            feed.push({
              id: `pay-${p.id}`,
              placeName: p.lotName,
              bay: p.bayNumber,
              text: p.kind === "extra_time" ? `paid ₹${p.amount} extra time` : `paid ₹${p.amount}`,
              timeIso: p.createdAtIso,
              kind: "pay",
            });
          } else if (p.status === "refunded") {
            feed.push({
              id: `ref-${p.id}`,
              placeName: p.lotName,
              bay: p.bayNumber,
              text: `refunded ₹${p.amount}`,
              timeIso: p.createdAtIso,
              kind: "refund",
            });
          }
        }

        feed.sort((a, b) => Date.parse(b.timeIso) - Date.parse(a.timeIso));
        setEvents(feed.slice(0, 6));
        setActiveCount(
          relevantBookings.filter((b: ServerBooking) => b.status === "confirmed" || b.status === "parked")
            .length,
        );
      } catch {
        // leave current state unchanged on transient error
      } finally {
        if (alive) setLoading(false);
      }
    };

    void loadRealEvents();
    const timer = window.setInterval(() => void loadRealEvents(), 10_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [placeIds]);

  const icon: Record<RealEvent["kind"], string> = {
    entry: "↘",
    book: "★",
    exit: "↗",
    pay: "₹",
    refund: "↺",
  };
  const col: Record<RealEvent["kind"], string> = {
    entry: "#1b7e58",
    book: "#15463b",
    exit: "#68827b",
    pay: "#b77110",
    refund: "#0f766e",
  };

  return (
    <Panel>
      <div className="flex items-center justify-between px-5 pb-2 pt-4">
        <div>
          <div className="text-sm font-bold">Live activity</div>
          <div className="text-[11.5px]" style={{ color: "var(--tx3)" }}>
            Real gate scans &amp; bookings
          </div>
        </div>
        <div
          className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
          style={{ borderColor: "var(--bd)" }}
        >
          <span className="relative grid h-2 w-2 place-items-center">
            <span className="pk-ping absolute h-2 w-2 rounded-full bg-slot-available" />
            <span className="h-2 w-2 rounded-full bg-slot-available" />
          </span>
          <span className="font-bold tabular-nums">{activeCount}</span>
          <span className="text-[11px]" style={{ color: "var(--tx3)" }}>
            active
          </span>
        </div>
      </div>

      <div className="flex flex-col px-3 pb-3">
        {loading ? (
          <div className="px-2 py-8 text-center text-xs" style={{ color: "var(--tx3)" }}>
            Loading live bookings…
          </div>
        ) : events.length === 0 ? (
          <div className="px-2 py-8 text-center text-xs" style={{ color: "var(--tx3)" }}>
            No live activity yet. Real bookings and gate scans will appear here.
          </div>
        ) : (
          events.map((e, i) => (
            <div
              key={e.id}
              className="flex items-center gap-3 rounded-xl px-2 py-2"
              style={{
                animation: i === 0 ? `${sc}-in .32s cubic-bezier(.2,.8,.2,1) both` : undefined,
                opacity: 1 - i * 0.08,
              }}
            >
              <PlaceTile name={e.placeName} size={28} />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-xs">
                  <span className="font-semibold">{e.bay}</span>{" "}
                  <span style={{ color: "var(--tx2)" }}>{e.text}</span>
                </div>
                <div className="truncate text-[11px]" style={{ color: "var(--tx3)" }}>
                  {e.placeName} ·{" "}
                  {new Intl.DateTimeFormat("en-IN", {
                    hour: "numeric",
                    minute: "2-digit",
                    hour12: true,
                  }).format(new Date(e.timeIso))}
                </div>
              </div>
              <span
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold"
                style={{ color: col[e.kind], background: "var(--card2)" }}
              >
                {icon[e.kind]}
              </span>
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}

function SourcesDonut({
  shares,
  total,
  keyId,
}: {
  shares: number[];
  total: number;
  keyId: string;
}) {
  const r = 46;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const [hi, setHi] = React.useState(-1);

  return (
    <div className="flex items-center gap-4 px-5 pb-5 pt-1">
      <div className="relative shrink-0">
        <svg key={keyId} width="116" height="116" viewBox="0 0 120 120" className="-rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" strokeWidth="14" stroke="#edf4f0" />
          {shares.map((s, i) => {
            const src = SOURCES[i]!;
            const el = (
              <circle
                key={i}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                strokeWidth={hi === i ? 17 : 14}
                strokeDasharray={`${Math.max(0, s * c - 2)} ${c}`}
                strokeDashoffset={-acc * c}
                stroke={src.color}
                style={{ transition: "stroke-width .15s", opacity: hi >= 0 && hi !== i ? 0.35 : 1 }}
                onPointerEnter={() => setHi(i)}
                onPointerLeave={() => setHi(-1)}
              />
            );
            acc += s;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center leading-tight">
          <div>
            <div className="text-sm font-bold tabular-nums">
              {hi >= 0 ? `${((shares[hi] ?? 0) * 100).toFixed(0)}%` : fmt(total)}
            </div>
            <div className="text-[10px]" style={{ color: "var(--tx3)" }}>
              {hi >= 0 ? SOURCES[hi]?.label : "bookings"}
            </div>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {SOURCES.map((s, i) => (
          <div
            key={s.id}
            className="flex items-center gap-2 rounded-md px-1 text-[11.5px]"
            onPointerEnter={() => setHi(i)}
            onPointerLeave={() => setHi(-1)}
            style={{ background: hi === i ? "var(--hv)" : undefined }}
          >
            <span className="h-2 w-2 shrink-0 rounded-xs" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate" style={{ color: "var(--tx2)" }}>
              {s.label}
            </span>
            <span className="font-semibold tabular-nums">
              {((shares[i] ?? 0) * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActivityHeatmap({
  heat,
}: {
  heat: { cells: { v: number; daysAgo: number }[][]; max: number };
}) {
  const [hi, setHi] = React.useState<{ v: number; daysAgo: number } | null>(null);
  const flat = heat.cells.flat().filter((c) => c.v >= 0).sort((a, b) => a.daysAgo - b.daysAgo);
  const total = flat.reduce((t, c) => t + c.v, 0);
  let streak = 0;
  for (const c of flat) {
    if (c.v > 0) streak++;
    else break;
  }
  const best = flat.reduce((m, c) => (c.v > m.v ? c : m), { v: 0, daysAgo: 0 });
  const wd = [0, 0, 0, 0, 0, 0, 0];
  flat.forEach((c) => {
    const idx = new Date(Date.now() - c.daysAgo * 864e5).getDay();
    wd[idx] = (wd[idx] ?? 0) + c.v;
  });
  const bestWd =
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][wd.indexOf(Math.max(...wd))] ?? "Sat";

  return (
    <div className="px-5 pb-5 pt-1">
      <div className="flex gap-[3px]">
        {heat.cells.map((col, w) => (
          <div key={w} className="flex flex-1 flex-col gap-[3px]">
            {col.map((c, d) => {
              const k = c.v < 0 ? -1 : Math.pow(c.v / heat.max, 0.65);
              return (
                <div
                  key={d}
                  className="aspect-square w-full rounded-[3px] transition-transform hover:scale-125"
                  onPointerEnter={() => c.v >= 0 && setHi(c)}
                  onPointerLeave={() => setHi(null)}
                  style={{
                    background:
                      k < 0
                        ? "transparent"
                        : k < 0.05
                          ? "#edf4f0"
                          : `color-mix(in srgb, #15463b ${Math.round(18 + k * 82)}%, transparent)`,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px]" style={{ color: "var(--tx3)" }}>
        <span>
          {hi ? (
            <>
              <strong className="text-pk-ink">{hi.v}</strong> bookings · {dayLabel(hi.daysAgo, true)}
            </>
          ) : (
            <>
              <strong className="text-pk-ink">{fmt(total)}</strong> bookings in 6 months
            </>
          )}
        </span>
        <span className="flex items-center gap-1">
          Less
          {[0.1, 0.35, 0.65, 1].map((k) => (
            <span
              key={k}
              className="h-2.5 w-2.5 rounded-[2px]"
              style={{
                background: `color-mix(in srgb, #15463b ${Math.round(18 + k * 82)}%, transparent)`,
              }}
            />
          ))}
          More
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {[
          ["Streak", `${streak}d`, "active days"],
          ["Best day", String(best.v), dayLabel(best.daysAgo)],
          ["Peak", bestWd, "busiest day"],
        ].map(([l, v, sub]) => (
          <div
            key={l}
            className="rounded-xl border p-2.5"
            style={{ borderColor: "var(--bd)", background: "var(--card2)" }}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--tx3)" }}>
              {l}
            </div>
            <div className="mt-0.5 truncate text-sm font-bold tabular-nums">{v}</div>
            <div className="truncate text-[10px]" style={{ color: "var(--tx3)" }}>
              {sub}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PayoutCard({
  unpaid,
  threshold,
  earnings,
  history,
}: {
  unpaid: number;
  threshold: number;
  earnings: number;
  history: { label: string; amount: number }[];
}) {
  const p = Math.min(1, unpaid / threshold);
  const v = useTween(unpaid);
  const [sent, setSent] = React.useState(false);

  return (
    <div
      className="relative overflow-hidden rounded-2xl border p-5"
      style={{
        borderColor: "var(--bd)",
        background:
          "linear-gradient(155deg, rgba(21,70,59,0.12), #ffffff 58%)",
        boxShadow: "var(--shadow)",
      }}
    >
      <div className="relative">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Payout</span>
          <span
            className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
            style={{
              background: p >= 1 ? "#e6f5ee" : "#eef4f1",
              color: p >= 1 ? "#1b7e58" : "#48635c",
            }}
          >
            {p >= 1 ? "Ready" : "Building up"}
          </span>
        </div>

        <div className="mt-3 text-[11.5px]" style={{ color: "var(--tx3)" }}>
          Balance this month
        </div>
        <div className="text-3xl font-bold tracking-tight tabular-nums text-pk-green-dark">
          {fmtRupee(v)}
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-pk-pale">
          <div
            className="h-full rounded-full transition-[width] duration-700"
            style={{
              width: `${p * 100}%`,
              background: "linear-gradient(90deg, #15463b, #2f7d69)",
            }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px]" style={{ color: "var(--tx3)" }}>
          <span>
            {p >= 1 ? "Minimum reached" : `${fmtRupee(Math.max(0, threshold - unpaid))} to go`}
          </span>
          <span>Min {fmtRupee(threshold)}</span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border bg-white p-2.5" style={{ borderColor: "var(--bd)" }}>
            <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--tx3)" }}>
              Next payout
            </div>
            <div className="mt-0.5 font-bold">1st of month</div>
          </div>
          <div className="rounded-xl border bg-white p-2.5" style={{ borderColor: "var(--bd)" }}>
            <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--tx3)" }}>
              In range
            </div>
            <div className="mt-0.5 font-bold tabular-nums">{fmtRupee(earnings)}</div>
          </div>
        </div>

        <button
          type="button"
          disabled={p < 1 || sent}
          onClick={() => setSent(true)}
          className="mt-4 h-10 w-full rounded-full text-xs font-semibold text-white transition active:scale-[.98] disabled:opacity-45 cursor-pointer"
          style={{ background: sent ? "#1b7e58" : "#15463b" }}
        >
          {sent ? `✓ ${fmtRupee(unpaid)} payout requested` : "Request payout"}
        </button>

        <div className="mt-5 text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: "var(--tx3)" }}>
          Past payouts
        </div>
        <div className="mt-1.5 flex flex-col">
          {history.map((h, i) => {
            const mx = Math.max(1, ...history.map((x) => x.amount));
            return (
              <div
                key={h.label}
                className="flex items-center gap-3 border-t py-2 text-xs"
                style={{ borderColor: i ? "var(--bd)" : "transparent" }}
              >
                <span className="w-10 shrink-0 font-medium" style={{ color: "var(--tx2)" }}>
                  {h.label}
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-pk-pale">
                  <div
                    className="pk-grow h-full rounded-full bg-pk-green-dark"
                    style={{ width: `${(h.amount / mx) * 100}%`, animationDelay: `${i * 50}ms` }}
                  />
                </div>
                <span className="w-14 text-right font-semibold tabular-nums">
                  {fmtRupee(h.amount)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PlaceTile({ name, size }: { name: string; size: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center text-white"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: "linear-gradient(145deg, #2f7d69, #15463b)",
      }}
      aria-hidden="true"
    >
      <Building2 style={{ width: Math.round(size * 0.52), height: Math.round(size * 0.52) }} />
    </span>
  );
}
