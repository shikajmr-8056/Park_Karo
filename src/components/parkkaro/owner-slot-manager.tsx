import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bike,
  CarFront,
  CheckCircle2,
  Edit3,
  Layers3,
  LayoutGrid,
  Map as MapIcon,
  Printer,
  QrCode,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  FloorSlotGrid,
  SLOT_STATUS_META,
  SlotLegend,
} from "@/components/parkkaro/parkkaro-shared";
import { ScaledLayoutSvg } from "@/components/parkkaro/plan-my-parking";
import {
  buildDefaultGates,
  convertPlanToDemoSlots,
  DEFAULT_PLANNER_DIMENSIONS,
  type FloorLayoutOption,
  generateTopLayouts,
  isSpotInsideBoundary,
  makeRectanglePolygon,
  PLANNER_DISCLAIMER,
  type PlannedSpot,
  recalcLayoutTotals,
  type SavedFloorPlan,
  spotOverlapsBlockedZone,
  spotsOverlap,
} from "@/lib/parking-planner";
import {
  countSlots,
  type DemoLot,
  type DemoSlot,
  type FloorCode,
  type SlotVisualStatus,
} from "@/lib/parkkaro-data";
import { formatCurrency, type VehicleCategory } from "@/lib/parking-domain";
import {
  saveCustomOwnerLot,
  saveOwnerPlanRecord,
  type SavedOwnerPlanRecord,
} from "@/lib/owner-store";
import { cn } from "@/lib/utils";

interface OwnerSlotManagerProps {
  lot: DemoLot;
  planRecord?: SavedOwnerPlanRecord | undefined;
  activeFloor: FloorCode;
  onChangeFloor: (floor: FloorCode) => void;
  onUpdateLot: (updatedLot: DemoLot) => void;
  onUpdatePlanRecord?: ((updatedRecord: SavedOwnerPlanRecord) => void) | undefined;
  onOpenPlanner: () => void;
}

/**
 * Generates a fallback scaled floor layout for lots created before Plan my parking,
 * so every property uses the exact same sign-up scaled map experience.
 */
export function buildFallbackFloorPlan(lot: DemoLot, floor: FloorCode): SavedFloorPlan {
  const boundary = makeRectanglePolygon(28, 20);
  const gates = buildDefaultGates(boundary, 1, 1);
  const opts = generateTopLayouts({
    floor,
    boundary,
    gates,
    blockedZones: [],
    requestedTwoWheelerPercent: Math.min(60, lot.twoWheelerPercent || 40),
    dimensions: DEFAULT_PLANNER_DIMENSIONS,
    tariffs: lot.tariffs,
  });
  const best = opts[0]!;
  return {
    floor,
    shapeMode: "rectangle",
    lengthInput: 20,
    widthInput: 28,
    boundary,
    gates,
    blockedZones: [],
    selectedOptionId: best.id,
    chosenLayout: best,
  };
}

export function OwnerSlotManager({
  lot,
  planRecord,
  activeFloor,
  onChangeFloor,
  onUpdateLot,
  onUpdatePlanRecord,
  onOpenPlanner,
}: OwnerSlotManagerProps) {
  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [vehicleFilter, setVehicleFilter] = useState<"all" | VehicleCategory>("all");
  const [selectedSpotCode, setSelectedSpotCode] = useState<string | null>(null);
  const [fallbackOverrides, setFallbackOverrides] = useState<Record<string, SavedFloorPlan>>({});
  const [qrSheetOpen, setQrSheetOpen] = useState(false);

  const effectiveFloor = lot.floors.includes(activeFloor) ? activeFloor : lot.floors[0]!;
  const overrideKey = `${lot.id}:${effectiveFloor}`;

  // Resolve the scaled floor plan for this floor (saved from sign-up/planner, edited fallback, or auto-generated fallback)
  const savedFloorPlan = planRecord?.floorPlans.find((fp) => fp.floor === effectiveFloor);
  const fallbackPlan = useMemo(
    () => buildFallbackFloorPlan(lot, effectiveFloor),
    [lot.id, effectiveFloor, lot.twoWheelerPercent, lot.tariffs],
  );
  const activeFloorPlan: SavedFloorPlan =
    savedFloorPlan ?? fallbackOverrides[overrideKey] ?? fallbackPlan;
  const layout: FloorLayoutOption = activeFloorPlan.chosenLayout;

  // Match DemoSlot statuses to scaled SVG spot codes
  const floorSlots = useMemo(
    () => lot.slots.filter((s) => s.floor === effectiveFloor),
    [lot.slots, effectiveFloor],
  );

  const spotStatusMap = useMemo(() => {
    const map: Record<string, SlotVisualStatus> = {};
    for (const spot of layout.spots) {
      const fullCode = `${effectiveFloor}-${spot.code}`;
      const match =
        floorSlots.find((s) => s.bayNumber === fullCode) ??
        floorSlots.find((s) => s.bayNumber.endsWith(`-${spot.code}`));
      map[spot.code] = match?.status ?? "available";
    }
    return map;
  }, [layout.spots, floorSlots, effectiveFloor]);

  // Unified list of DemoSlots synced 1:1 with the scaled layout (so Map, List, and pill counts always match)
  const displayFloorSlots: DemoSlot[] = useMemo(
    () =>
      layout.spots.map((spot) => {
        const fullCode = `${effectiveFloor}-${spot.code}`;
        const existing =
          floorSlots.find((s) => s.bayNumber === fullCode) ??
          floorSlots.find((s) => s.bayNumber.endsWith(`-${spot.code}`));
        return (
          existing ?? {
            id: `${lot.id}-${effectiveFloor}-${spot.code}`,
            bayNumber: fullCode,
            floor: effectiveFloor,
            zone: spot.zone,
            category: spot.category,
            status: spotStatusMap[spot.code] ?? "available",
            sensorId: `SNS-${effectiveFloor}-${spot.code}`,
          }
        );
      }),
    [layout.spots, floorSlots, effectiveFloor, lot.id, spotStatusMap],
  );

  // Live floor counts (always synced to what's rendered on the map & list)
  const floorCounts = useMemo(() => countSlots(displayFloorSlots), [displayFloorSlots]);
  const bikeCount = layout.spots.filter((s) => s.category === "two-wheeler").length;
  const carCount = layout.spots.filter((s) => s.category === "four-wheeler").length;

  // Dim spots filtered out by vehicle toggle in Map View
  const dimmedSpotIds = useMemo(() => {
    if (vehicleFilter === "all") return undefined;
    const set = new Set<string>();
    for (const s of layout.spots) {
      if (s.category !== vehicleFilter) set.add(s.id);
    }
    return set;
  }, [layout.spots, vehicleFilter]);

  // Selected spot object (fallback to first spot on floor)
  const selectedPlannedSpot: PlannedSpot | null =
    layout.spots.find((s) => s.code === selectedSpotCode) ?? layout.spots[0] ?? null;
  const selectedDemoSlot: DemoSlot | null = selectedPlannedSpot
    ? displayFloorSlots.find((s) => s.bayNumber === `${effectiveFloor}-${selectedPlannedSpot.code}`) ??
      null
    : null;
  const selectedStatus: SlotVisualStatus = selectedPlannedSpot
    ? spotStatusMap[selectedPlannedSpot.code] ?? "available"
    : "available";

  // Helper to update a saved spot's live status in both React state and sessionStorage
  const handleStatusChange = (status: SlotVisualStatus) => {
    if (!selectedPlannedSpot) return;
    const targetBay = `${effectiveFloor}-${selectedPlannedSpot.code}`;
    let found = false;
    const updatedSlots = lot.slots.map((s) => {
      if (
        s.floor === effectiveFloor &&
        (s.bayNumber === targetBay || s.bayNumber.endsWith(`-${selectedPlannedSpot.code}`))
      ) {
        found = true;
        return { ...s, status };
      }
      return s;
    });

    // If this lot didn't yet have DemoSlots generated from the plan, append it cleanly
    const finalSlots = found
      ? updatedSlots
      : [
          ...updatedSlots,
          {
            id: `${lot.id}-${effectiveFloor}-${selectedPlannedSpot.code}`,
            bayNumber: targetBay,
            floor: effectiveFloor,
            zone: selectedPlannedSpot.zone,
            category: selectedPlannedSpot.category,
            status,
            sensorId: `SNS-${effectiveFloor}-${selectedPlannedSpot.code}`,
          },
        ];

    const updatedLot: DemoLot = { ...lot, slots: finalSlots };
    onUpdateLot(updatedLot);
    if (planRecord) saveCustomOwnerLot(updatedLot);
    toast.success(`Spot ${targetBay} marked ${SLOT_STATUS_META[status].label}.`);
  };

  // Mark all spots on this floor Free
  const handleMarkFloorFree = () => {
    const otherFloorSlots = lot.slots.filter((s) => s.floor !== effectiveFloor);
    const clearedFloorSlots: DemoSlot[] = displayFloorSlots.map((s) => ({
      ...s,
      status: "available",
    }));
    const updatedLot: DemoLot = {
      ...lot,
      slots: [...otherFloorSlots, ...clearedFloorSlots],
    };
    onUpdateLot(updatedLot);
    if (planRecord) saveCustomOwnerLot(updatedLot);
    toast.success(`All spots on ${effectiveFloor} marked Free.`);
  };

  // Move / nudge selected spot on the scaled map (same checks as sign-up Step 6!)
  const handleMoveSpot = (dx: number, dy: number) => {
    if (!selectedPlannedSpot) return;
    const moved: PlannedSpot = {
      ...selectedPlannedSpot,
      cx: Number((selectedPlannedSpot.cx + dx).toFixed(2)),
      cy: Number((selectedPlannedSpot.cy + dy).toFixed(2)),
    };

    if (!isSpotInsideBoundary(moved, activeFloorPlan.boundary)) {
      toast.error("That spot would cross outside your parking boundary.");
      return;
    }
    if (activeFloorPlan.blockedZones.some((z) => spotOverlapsBlockedZone(moved, z))) {
      toast.error("That spot would hit an area you can't use.");
      return;
    }
    if (layout.spots.some((s) => s.id !== moved.id && spotsOverlap(moved, s))) {
      toast.error("That spot would overlap another parking spot.");
      return;
    }

    const nextSpots = layout.spots.map((s) => (s.id === moved.id ? moved : s));
    persistFloorSpots(nextSpots);
  };

  // Remove selected spot from the floor layout
  const handleRemoveSpot = () => {
    if (!selectedPlannedSpot) return;
    if (layout.spots.length <= 1) {
      toast.error("Keep at least one parking spot on this floor.");
      return;
    }
    const nextSpots = layout.spots.filter((s) => s.id !== selectedPlannedSpot.id);
    const removedCode = selectedPlannedSpot.code;
    persistFloorSpots(nextSpots);
    setSelectedSpotCode(null);
    toast.success(`Spot ${effectiveFloor}-${removedCode} removed.`);
  };

  // Reset floor spots back to automatic plan
  const handleResetFloor = () => {
    const dims = planRecord?.dimensions ?? DEFAULT_PLANNER_DIMENSIONS;
    const opts = generateTopLayouts({
      floor: effectiveFloor,
      boundary: activeFloorPlan.boundary,
      gates: activeFloorPlan.gates,
      blockedZones: activeFloorPlan.blockedZones,
      requestedTwoWheelerPercent: lot.twoWheelerPercent,
      dimensions: dims,
      tariffs: lot.tariffs,
    });
    const baseOpt = opts.find((o) => o.id === activeFloorPlan.selectedOptionId) ?? opts[0]!;
    persistFloorSpots(baseOpt.spots);
    setSelectedSpotCode(null);
    toast.success(`Floor ${effectiveFloor} reset to its layout plan.`);
  };

  const persistFloorSpots = (nextSpots: PlannedSpot[]) => {
    const updatedLayout = recalcLayoutTotals({ ...layout, spots: nextSpots }, lot.tariffs);
    const updatedFloorPlan: SavedFloorPlan = {
      ...activeFloorPlan,
      chosenLayout: updatedLayout,
    };

    const nextFloorPlans = planRecord
      ? planRecord.floorPlans.map((fp) => (fp.floor === effectiveFloor ? updatedFloorPlan : fp))
      : lot.floors.map((fl) =>
          fl === effectiveFloor
            ? updatedFloorPlan
            : fallbackOverrides[`${lot.id}:${fl}`] ?? buildFallbackFloorPlan(lot, fl),
        );

    // Keep existing statuses when rebuilding DemoSlots
    const existingStatusByBay = new Map<string, SlotVisualStatus>();
    for (const s of lot.slots) existingStatusByBay.set(s.bayNumber, s.status);

    const rebuiltSlots = convertPlanToDemoSlots(lot.id, nextFloorPlans).map((s) => ({
      ...s,
      status: existingStatusByBay.get(s.bayNumber) ?? "available",
    }));

    const updatedLot: DemoLot = { ...lot, slots: rebuiltSlots };
    onUpdateLot(updatedLot);

    if (planRecord) {
      const updatedRecord: SavedOwnerPlanRecord = {
        ...planRecord,
        floorPlans: nextFloorPlans,
      };
      saveCustomOwnerLot(updatedLot);
      saveOwnerPlanRecord(updatedRecord);
      onUpdatePlanRecord?.(updatedRecord);
    } else {
      setFallbackOverrides((prev) => ({
        ...prev,
        [overrideKey]: updatedFloorPlan,
      }));
    }
  };

  return (
    <div className="space-y-5">
      {/* Top summary strip synced with Plan my parking */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-pk-line bg-card p-4 sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-pk-ink">
              Floor {effectiveFloor}: {layout.title}
            </h2>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[10.5px] font-bold",
                lot.verificationStatus === "Verified"
                  ? "bg-slot-available-bg text-slot-available"
                  : "bg-slot-reserved-bg text-slot-reserved",
              )}
            >
              {lot.verificationStatus === "Pending review"
                ? "Waiting for approval"
                : lot.verificationStatus}
            </span>
          </div>
          <p className="text-xs text-pk-muted">
            {bikeCount} bikes · {carCount} cars · Full for{" "}
            {lot.tariffs["four-wheeler"].baseHours}h:{" "}
            <strong className="text-pk-green-dark">
              {formatCurrency(layout.totalEarningsBase)}
            </strong>{" "}
            · Full day max:{" "}
            <strong className="text-pk-ink">
              {formatCurrency(layout.totalEarningsDailyMax)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQrSheetOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-white px-4 py-2 text-xs font-semibold text-pk-ink transition hover:bg-pk-pale cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5 text-pk-green-dark" />
            Print Spot QRs
          </button>
          <button
            type="button"
            onClick={onOpenPlanner}
            className="inline-flex items-center gap-1.5 rounded-full bg-pk-green-dark px-4 py-2 text-xs font-semibold text-white transition hover:bg-pk-green cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit in Plan my parking
          </button>
        </div>
      </div>

      {/* Main layout + spot inspector */}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4 rounded-3xl border border-pk-line bg-card p-4 sm:p-6">
          {/* Floor tabs + View toggle + Bike/Car filter */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {lot.floors.map((floor) => (
                <button
                  key={floor}
                  type="button"
                  onClick={() => {
                    onChangeFloor(floor);
                    setSelectedSpotCode(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                    effectiveFloor === floor
                      ? "bg-pk-green-dark text-white"
                      : "border border-pk-line bg-pk-canvas text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <Layers3 className="h-3 w-3" /> {floor}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* All / Bike / Car filter */}
              <div className="inline-flex rounded-full border border-pk-line bg-pk-canvas p-0.5">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "two-wheeler", label: "Bike" },
                    { id: "four-wheeler", label: "Car" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setVehicleFilter(item.id)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                      vehicleFilter === item.id
                        ? "bg-pk-green-dark text-white"
                        : "text-pk-muted hover:text-pk-ink",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Map / List switch */}
              <div className="inline-flex rounded-full border border-pk-line bg-pk-canvas p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("map")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                    viewMode === "map" ? "bg-white text-pk-green-dark shadow-xs" : "text-pk-muted",
                  )}
                >
                  <MapIcon className="h-3 w-3" /> Map
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                    viewMode === "list" ? "bg-white text-pk-green-dark shadow-xs" : "text-pk-muted",
                  )}
                >
                  <LayoutGrid className="h-3 w-3" /> List
                </button>
              </div>
            </div>
          </div>

          {/* Quick live counts pills */}
          <div className="grid grid-cols-4 gap-2 text-center">
            {(
              [
                { label: "Free", val: floorCounts.available, cls: "bg-slot-available-bg text-slot-available" },
                { label: "Taken", val: floorCounts.occupied, cls: "bg-slot-occupied-bg text-slot-occupied" },
                { label: "Booked", val: floorCounts.reserved, cls: "bg-slot-reserved-bg text-slot-reserved" },
                { label: "Not in use", val: floorCounts.blocked, cls: "bg-slot-blocked-bg text-slot-blocked" },
              ] as const
            ).map((chip) => (
              <div key={chip.label} className={cn("rounded-xl px-2 py-1.5", chip.cls)}>
                <p className="text-sm font-bold leading-none tabular-nums">{chip.val}</p>
                <p className="mt-0.5 text-[10px] font-semibold">{chip.label}</p>
              </div>
            ))}
          </div>

          {/* Map View (exact scaled SVG from sign-up) vs List View */}
          {viewMode === "map" ? (
            <div className="space-y-2.5">
              <div className="aspect-[16/10] w-full">
                <ScaledLayoutSvg
                  boundary={activeFloorPlan.boundary}
                  gates={activeFloorPlan.gates}
                  blockedZones={activeFloorPlan.blockedZones}
                  lanes={layout.lanes}
                  spots={layout.spots}
                  selectedSpotId={selectedPlannedSpot?.id}
                  spotStatuses={spotStatusMap}
                  dimmedSpotIds={dimmedSpotIds}
                  onSelectSpot={(id) => {
                    const spot = layout.spots.find((s) => s.id === id);
                    if (spot) setSelectedSpotCode(spot.code);
                  }}
                />
              </div>
              <p className="text-[11px] text-pk-muted">{PLANNER_DISCLAIMER}</p>
            </div>
          ) : (
            <FloorSlotGrid
              slots={displayFloorSlots}
              vehicleFilter={vehicleFilter === "all" ? undefined : vehicleFilter}
              selectedSlotId={selectedDemoSlot?.id}
              allowNonAvailableClick
              onSelectSlot={(slot) => {
                const code = slot.bayNumber.replace(`${effectiveFloor}-`, "");
                setSelectedSpotCode(code);
              }}
            />
          )}

          <div className="border-t border-pk-line pt-3.5">
            <SlotLegend compact />
          </div>
        </div>

        {/* Selected Spot Inspector: Status + Move / Remove + Quick Floor Actions */}
        <div className="h-fit space-y-4 rounded-3xl border border-pk-line bg-card p-5">
          {selectedPlannedSpot ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-pk-muted">
                    Selected spot
                  </p>
                  <h3 className="text-xl font-bold text-pk-ink">
                    {effectiveFloor}-{selectedPlannedSpot.code}
                  </h3>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-pk-muted">
                    {selectedPlannedSpot.category === "two-wheeler" ? (
                      <Bike className="h-3.5 w-3.5 text-pk-green" />
                    ) : (
                      <CarFront className="h-3.5 w-3.5 text-pk-green-dark" />
                    )}
                    {selectedPlannedSpot.category === "two-wheeler" ? "Bike" : "Car"} ·{" "}
                    {selectedPlannedSpot.width} × {selectedPlannedSpot.length} m ·{" "}
                    {selectedPlannedSpot.zone}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                    SLOT_STATUS_META[selectedStatus].badgeClass,
                  )}
                >
                  {SLOT_STATUS_META[selectedStatus].label}
                </span>
              </div>

              {/* Change live spot status */}
              <div className="space-y-2 border-t border-pk-line pt-4">
                <p className="text-xs font-semibold text-pk-ink">Change spot status</p>
                <div className="grid grid-cols-2 gap-2">
                  {(["available", "occupied", "reserved", "blocked"] as SlotVisualStatus[]).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => handleStatusChange(status)}
                        className={cn(
                          "rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer",
                          selectedStatus === status
                            ? SLOT_STATUS_META[status].badgeClass + " ring-2 ring-pk-green-dark/25"
                            : "border-pk-line bg-pk-canvas text-pk-ink hover:bg-white",
                        )}
                      >
                        {SLOT_STATUS_META[status].label}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {/* Move / Remove spot (matches sign-up Step 6!) */}
              <div className="space-y-2.5 border-t border-pk-line pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-pk-ink">Move or remove spot</p>
                  <button
                    type="button"
                    onClick={handleResetFloor}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-pk-muted hover:text-pk-green-dark cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset floor
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Move spot left"
                      onClick={() => handleMoveSpot(-0.5, 0)}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move spot up"
                      onClick={() => handleMoveSpot(0, -0.5)}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move spot down"
                      onClick={() => handleMoveSpot(0, 0.5)}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move spot right"
                      onClick={() => handleMoveSpot(0.5, 0)}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleRemoveSpot}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slot-occupied px-3 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-pk-muted">Tap any parking spot on the map to manage it.</p>
          )}

          {/* Floor quick action */}
          <div className="border-t border-pk-line pt-4">
            <button
              type="button"
              onClick={handleMarkFloorFree}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-pk-line bg-pk-pale/55 text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark all {effectiveFloor} spots free
            </button>
          </div>
        </div>
      </div>

      {/* Printable fixed Spot QR sheet (one fixed QR per spot, opens "Park now" only) */}
      <Dialog open={qrSheetOpen} onOpenChange={setQrSheetOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto rounded-3xl border-pk-line bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-pk-ink">
              Printable Spot QRs — {lot.name} ({effectiveFloor})
            </DialogTitle>
            <DialogDescription className="text-xs text-pk-muted">
              Each spot has one fixed QR code. Scanning it opens only &ldquo;Park now&rdquo;.
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-pk-green-dark px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Print sheet
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
            {displayFloorSlots.map((slot) => {
              const origin =
                typeof window !== "undefined" ? window.location.origin : "https://parkkaro.app";
              const spotUrl = `${origin}/spot/${encodeURIComponent(lot.id)}/${encodeURIComponent(slot.bayNumber)}`;
              return (
                <div
                  key={slot.id}
                  className="flex flex-col items-center rounded-2xl border border-pk-line bg-pk-canvas/40 p-3 text-center break-inside-avoid"
                >
                  <QRCodeSVG value={spotUrl} size={96} fgColor="#15463b" level="M" />
                  <p className="mt-2 text-sm font-bold text-pk-ink">{slot.bayNumber}</p>
                  <p className="text-[10.5px] font-semibold text-pk-green">
                    {slot.category === "two-wheeler" ? "Bike" : "Car"} · Scan to Park now
                  </p>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
