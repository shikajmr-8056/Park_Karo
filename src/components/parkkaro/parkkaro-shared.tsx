import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Ban,
  Bike,
  CarFront,
  CheckCircle2,
  Clock3,
  Loader2,
  ParkingSquareOff,
  SearchX,
  WifiOff,
  Zap,
} from "lucide-react";

import type { DemoSlot, SlotVisualStatus } from "@/lib/parkkaro-data";
import type { VehicleCategory } from "@/lib/parking-domain";
import { cn } from "@/lib/utils";

export function ParkKaroLogo({
  dark = false,
  size = "md",
}: {
  dark?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const iconSize = size === "sm" ? "h-8 w-8" : size === "lg" ? "h-12 w-12" : "h-10 w-10";
  const textSize = size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg";

  return (
    <span className="inline-flex items-center gap-2 select-none">
      <img
        src="/images/parkkaro-logo.png"
        alt="ParkKaro"
        className={cn(
          "shrink-0 object-contain",
          iconSize,
          dark && "brightness-0 invert",
        )}
      />
      <span
        className={cn(
          "font-bold tracking-[-0.045em]",
          textSize,
          dark ? "text-white" : "text-pk-ink",
        )}
      >
        Park<span className={dark ? "text-pk-lime" : "text-pk-green"}>Karo</span>
      </span>
    </span>
  );
}

export function DemoPill({
  label = "Live",
  dark = false,
  className,
}: {
  label?: string | undefined;
  dark?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide",
        dark
          ? "border border-white/15 bg-white/10 text-pk-lime"
          : "border border-pk-line bg-pk-pale/75 text-pk-green-dark",
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dark ? "bg-pk-lime" : "bg-pk-green")} />
      {label}
    </span>
  );
}

export const SLOT_STATUS_META: Record<
  SlotVisualStatus,
  {
    label: string;
    short: string;
    icon: typeof CheckCircle2;
    tileClass: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  available: {
    label: "Free",
    short: "Free",
    icon: CheckCircle2,
    tileClass:
      "border-slot-available/40 bg-slot-available-bg text-slot-available hover:border-slot-available hover:shadow-md",
    badgeClass: "border-slot-available/30 bg-slot-available-bg text-slot-available",
    dotClass: "bg-slot-available",
  },
  occupied: {
    label: "Taken",
    short: "Taken",
    icon: CarFront,
    tileClass:
      "border-slot-occupied/35 bg-slot-occupied-bg text-slot-occupied hover:border-slot-occupied/60",
    badgeClass: "border-slot-occupied/25 bg-slot-occupied-bg text-slot-occupied",
    dotClass: "bg-slot-occupied",
  },
  reserved: {
    label: "Booked",
    short: "Booked",
    icon: Clock3,
    tileClass:
      "border-slot-reserved/40 bg-slot-reserved-bg text-slot-reserved hover:border-slot-reserved/70",
    badgeClass: "border-slot-reserved/30 bg-slot-reserved-bg text-slot-reserved",
    dotClass: "bg-slot-reserved",
  },
  blocked: {
    label: "Not in use",
    short: "Off",
    icon: Ban,
    tileClass:
      "border-slot-blocked/35 bg-slot-blocked-bg text-slot-blocked hover:border-slot-blocked/60",
    badgeClass: "border-slot-blocked/25 bg-slot-blocked-bg text-slot-blocked",
    dotClass: "bg-slot-blocked",
  },
};

export function SlotLegend({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center", compact ? "gap-2" : "gap-3")}>
      {(Object.keys(SLOT_STATUS_META) as SlotVisualStatus[]).map((status) => {
        const meta = SLOT_STATUS_META[status];
        const Icon = meta.icon;
        return (
          <span
            key={status}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border font-medium",
              compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
              meta.badgeClass,
            )}
          >
            <Icon className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
            {meta.label}
          </span>
        );
      })}
    </div>
  );
}

export function FloorSlotGrid({
  slots,
  selectedSlotId,
  vehicleFilter,
  onSelectSlot,
  allowNonAvailableClick = false,
  compact = false,
}: {
  slots: DemoSlot[];
  selectedSlotId?: string | null | undefined;
  vehicleFilter?: VehicleCategory | "all" | undefined;
  onSelectSlot?: ((slot: DemoSlot) => void) | undefined;
  allowNonAvailableClick?: boolean | undefined;
  compact?: boolean | undefined;
}) {
  const twoWheelerSlots = slots.filter((s) => s.category === "two-wheeler");
  const carSlots = slots.filter((s) => s.category === "four-wheeler");

  const renderTile = (slot: DemoSlot) => {
    const meta = SLOT_STATUS_META[slot.status];
    const StatusIcon = meta.icon;
    const isSelected = selectedSlotId === slot.id;
    const matchesFilter = !vehicleFilter || vehicleFilter === "all" || slot.category === vehicleFilter;
    const clickable = Boolean(onSelectSlot) && (allowNonAvailableClick || slot.status === "available") && matchesFilter;

    return (
      <button
        key={slot.id}
        type="button"
        onClick={() => clickable && onSelectSlot?.(slot)}
        disabled={!clickable && !allowNonAvailableClick}
        aria-label={`${slot.bayNumber}, ${slot.category === "two-wheeler" ? "bike" : "car"}, ${meta.label}`}
        className={cn(
          "group relative flex flex-col items-start justify-between rounded-xl border text-left transition-all duration-150",
          compact ? "min-h-[54px] p-2" : "min-h-[68px] p-2.5",
          meta.tileClass,
          isSelected && "ring-2 ring-pk-green-dark ring-offset-2 ring-offset-card scale-[1.02] shadow-md",
          !matchesFilter && "opacity-35",
          clickable ? "cursor-pointer" : "cursor-default",
        )}
      >
        <div className="flex w-full items-center justify-between gap-1">
          <span className={cn("font-bold tracking-tight", compact ? "text-xs" : "text-sm")}>
            {slot.bayNumber.replace(`${slot.floor}-`, "")}
          </span>
          <StatusIcon className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />
        </div>
        <div className="mt-1.5 flex w-full items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-xs font-medium opacity-90">
            {slot.category === "two-wheeler" ? (
              <Bike className="h-3 w-3" />
            ) : (
              <CarFront className="h-3 w-3" />
            )}
            {meta.short}
          </span>
          {slot.evReady && <Zap className="h-3 w-3 opacity-85" />}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {twoWheelerSlots.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-pk-muted">
              <Bike className="h-4 w-4 text-pk-green" />
              Bike parking spots
            </span>
            <span className="text-xs font-medium text-pk-muted">
              {twoWheelerSlots.filter((s) => s.status === "available").length}/{twoWheelerSlots.length} free
            </span>
          </div>
          <div className={cn("grid gap-2", compact ? "grid-cols-2 sm:grid-cols-6" : "grid-cols-2 sm:grid-cols-6")}>
            {twoWheelerSlots.map(renderTile)}
          </div>
        </div>
      )}

      {/* Driving aisle divider */}
      <div className="flex items-center gap-3 py-0.5">
        <div className="h-px flex-1 border-t border-dashed border-pk-line" />
        <span className="rounded-full bg-pk-canvas px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-pk-muted">
          Drive lane · Entry → Exit
        </span>
        <div className="h-px flex-1 border-t border-dashed border-pk-line" />
      </div>

      {carSlots.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-pk-muted">
              <CarFront className="h-4 w-4 text-pk-green" />
              Car parking spots
            </span>
            <span className="text-xs font-medium text-pk-muted">
              {carSlots.filter((s) => s.status === "available").length}/{carSlots.length} free
            </span>
          </div>
          <div className={cn("grid gap-2", compact ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-5")}>
            {carSlots.map(renderTile)}
          </div>
        </div>
      )}
    </div>
  );
}

export type AppUiState =
  | "normal"
  | "loading"
  | "empty"
  | "offline"
  | "parking-full"
  | "slot-taken"
  | "bay-occupied";

export function StateFeedbackCard({
  state,
  onAction,
  actionLabel,
  onSecondaryAction,
  secondaryLabel,
}: {
  state: Exclude<AppUiState, "normal">;
  onAction?: (() => void) | undefined;
  actionLabel?: string | undefined;
  onSecondaryAction?: (() => void) | undefined;
  secondaryLabel?: string | undefined;
}) {
  const configs: Record<
    Exclude<AppUiState, "normal">,
    {
      title: string;
      description: string;
      icon: typeof AlertCircle;
      tone: string;
      defaultAction: string;
    }
  > = {
    loading: {
      title: "Finding parking spots...",
      description: "Checking nearby parking and prices.",
      icon: Loader2,
      tone: "border-pk-line bg-card text-pk-green",
      defaultAction: "Skip wait",
    },
    empty: {
      title: "No parking found here",
      description: "Try a different street or landmark in Mandya.",
      icon: SearchX,
      tone: "border-pk-line bg-card text-pk-muted",
      defaultAction: "Reset filters",
    },
    offline: {
      title: "You are offline — your pass still works",
      description: "Live updates are paused. Open your saved QR pass at the gate.",
      icon: WifiOff,
      tone: "border-slot-reserved/40 bg-slot-reserved-bg/70 text-slot-reserved",
      defaultAction: "Open saved QR pass",
    },
    "parking-full": {
      title: "This place is full",
      description: "All parking spots here are taken or booked. Pick another spot nearby.",
      icon: ParkingSquareOff,
      tone: "border-slot-occupied/35 bg-slot-occupied-bg/75 text-slot-occupied",
      defaultAction: "See nearby free spots",
    },
    "slot-taken": {
      title: "This parking spot was just booked",
      description: "Someone booked it before you. Pick the next free spot. You were not charged.",
      icon: Clock3,
      tone: "border-slot-reserved/40 bg-slot-reserved-bg/75 text-slot-reserved",
      defaultAction: "Pick next free spot",
    },
    "bay-occupied": {
      title: "Someone is parked in your spot",
      description: "We can move you to a free spot right away, or you can report it.",
      icon: AlertCircle,
      tone: "border-slot-occupied/40 bg-slot-occupied-bg/80 text-slot-occupied",
      defaultAction: "Move to a free spot",
    },
  };

  const cfg = configs[state];
  const Icon = cfg.icon;

  return (
    <div className={cn("flex flex-col items-start justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center", cfg.tone)}>
      <div className="flex items-start gap-3.5">
        <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/85 shadow-xs">
          <Icon className={cn("h-5 w-5", state === "loading" && "animate-spin")} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-pk-ink">{cfg.title}</h3>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-pk-muted">{cfg.description}</p>
        </div>
      </div>
      {(onAction || onSecondaryAction) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-ink transition hover:bg-pk-pale/50"
            >
              {secondaryLabel ?? "Raise dispute"}
            </button>
          )}
          {onAction && (
            <button
              type="button"
              onClick={onAction}
              className="rounded-full bg-pk-green-dark px-4 py-2 text-xs font-semibold text-white transition hover:bg-pk-green"
            >
              {actionLabel ?? cfg.defaultAction}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function BrandFooter() {
  return (
    <footer className="border-t border-pk-line bg-card">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
        <ParkKaroLogo size="sm" />

        <Link
          to="/admin-login"
          className="rounded-md px-1.5 py-0.5 text-xs font-medium text-[#4a615c] underline-offset-4 transition hover:text-pk-green-dark hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pk-green-dark focus-visible:ring-offset-2"
        >
          Admin login
        </Link>
      </div>
    </footer>
  );
}
