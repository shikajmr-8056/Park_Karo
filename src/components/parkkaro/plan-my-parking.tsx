import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bike,
  CarFront,
  CheckCircle2,
  Crosshair,
  Edit3,
  Layers3,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { ParkKaroMap } from "@/components/parkkaro/parkkaro-map";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  type BlockedZone,
  buildDefaultGates,
  calibratePolygonFromCorners,
  convertPlanToDemoSlots,
  DEFAULT_PLANNER_DIMENSIONS,
  type FloorLayoutOption,
  fromMetres,
  type GateMarker,
  generateTopLayouts,
  getPolygonArea,
  getPolygonBounds,
  isSpotInsideBoundary,
  type LengthUnit,
  makeRectanglePolygon,
  MIX_PRESET_PERCENT,
  type MixPreset,
  type PlaceType,
  type PlannedSpot,
  PLANNER_DISCLAIMER,
  type PlannerDimensions,
  type Point,
  recalcLayoutTotals,
  type SavedFloorPlan,
  type ShapeMode,
  spotOverlapsBlockedZone,
  spotsOverlap,
  syncGatesToBoundary,
  toMetres,
} from "@/lib/parking-planner";
import {
  calculateVehicleAllocation,
  DEFAULT_TARIFFS,
  formatCurrency,
  type Tariff,
  type VehicleCategory,
} from "@/lib/parking-domain";
import { DEMO_LOTS, type DemoLot, type FloorCode, type SlotVisualStatus } from "@/lib/parkkaro-data";
import {
  saveCustomOwnerLot,
  saveOwnerPlanRecord,
  type SavedOwnerPlanRecord,
} from "@/lib/owner-store";
import { geocodeLocation, reverseGeocode } from "@/lib/real-parking-search";
import { cn } from "@/lib/utils";

const DRAFT_KEY = "pk_owner_planner_draft_v1";
const FLOOR_CODES: FloorCode[] = ["B1", "B2", "B3"];
const PLACE_TYPES: { value: PlaceType; label: string }[] = [
  { value: "mall", label: "Mall" },
  { value: "office", label: "Office" },
  { value: "empty land", label: "Empty land" },
  { value: "home", label: "Home" },
  { value: "other", label: "Other" },
];

export interface FloorDraft {
  floor: FloorCode;
  shapeMode: ShapeMode;
  lengthValue: number; // in current unit
  widthValue: number; // in current unit
  // Polygon photo/drawing calibration
  imageDataUrl?: string | undefined;
  pixelCorners: Point[];
  edge1RealValue: number;
  edge2RealValue: number;
  edge1Index: number;
  edge2Index: number;
  boundary: Point[]; // metres
  gates: GateMarker[];
  blockedZones: BlockedZone[];
  selectedOptionId?: string | undefined;
  customSpots?: PlannedSpot[] | undefined; // owner moved/removed spots override
  calibrationNote?: string | undefined;
}

export interface PlannerDraft {
  placeName: string;
  placeType: PlaceType;
  floorCount: number;
  entryGates: number;
  exitGates: number;
  unit: LengthUnit;
  floorDrafts: Record<FloorCode, FloorDraft>;
  address: string;
  landmark: string;
  lat: number;
  lng: number;
  mixPreset: MixPreset;
  twoWheelerPercent: number;
  tariffs: Record<VehicleCategory, Tariff>;
  dimensions: PlannerDimensions;
}

function createInitialFloorDraft(
  floor: FloorCode,
  entryGates = 1,
  exitGates = 1,
): FloorDraft {
  const widthM = 28;
  const lengthM = 20;
  const boundary = makeRectanglePolygon(widthM, lengthM);
  return {
    floor,
    shapeMode: "rectangle",
    lengthValue: lengthM,
    widthValue: widthM,
    pixelCorners: [],
    edge1RealValue: 20,
    edge2RealValue: 15,
    edge1Index: 0,
    edge2Index: 1,
    boundary,
    gates: buildDefaultGates(boundary, entryGates, exitGates),
    blockedZones: [],
  };
}

export function createInitialPlannerDraft(): PlannerDraft {
  return {
    placeName: "",
    placeType: "office",
    floorCount: 1,
    entryGates: 1,
    exitGates: 1,
    unit: "m",
    floorDrafts: {
      B1: createInitialFloorDraft("B1", 1, 1),
      B2: createInitialFloorDraft("B2", 1, 1),
      B3: createInitialFloorDraft("B3", 1, 1),
    },
    address: "Mandya, Karnataka",
    landmark: "",
    lat: 12.5218,
    lng: 76.8951,
    mixPreset: "equal",
    twoWheelerPercent: MIX_PRESET_PERCENT.equal,
    tariffs: {
      "two-wheeler": { ...DEFAULT_TARIFFS["two-wheeler"] },
      "four-wheeler": { ...DEFAULT_TARIFFS["four-wheeler"] },
    },
    dimensions: { ...DEFAULT_PLANNER_DIMENSIONS },
  };
}

export function loadPlannerDraft(): PlannerDraft {
  if (typeof window === "undefined") return createInitialPlannerDraft();
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return createInitialPlannerDraft();
    const parsed = JSON.parse(raw) as PlannerDraft;
    if (!parsed?.floorDrafts?.B1) return createInitialPlannerDraft();
    return parsed;
  } catch {
    return createInitialPlannerDraft();
  }
}

export function savePlannerDraft(draft: PlannerDraft) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore quota issues (e.g., very large photo data URL)
  }
}

export function clearPlannerDraft() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function draftFromSavedRecord(record: SavedOwnerPlanRecord): PlannerDraft {
  const base = createInitialPlannerDraft();
  base.placeName = record.placeName;
  base.placeType = record.placeType;
  base.floorCount = record.floorCount;
  base.entryGates = record.entryGates;
  base.exitGates = record.exitGates;
  base.address = record.address;
  base.landmark = record.landmark;
  base.lat = record.lat;
  base.lng = record.lng;
  base.twoWheelerPercent = record.twoWheelerPercent;
  base.mixPreset =
    record.twoWheelerPercent === 20
      ? "more-cars"
      : record.twoWheelerPercent === 40
        ? "equal"
        : record.twoWheelerPercent === 60
          ? "more-bikes"
          : "custom";
  base.tariffs = {
    "two-wheeler": { ...record.tariffs["two-wheeler"] },
    "four-wheeler": { ...record.tariffs["four-wheeler"] },
  };
  base.dimensions = { ...record.dimensions };

  for (const fp of record.floorPlans) {
    base.floorDrafts[fp.floor] = {
      floor: fp.floor,
      shapeMode: fp.shapeMode,
      lengthValue: fp.lengthInput,
      widthValue: fp.widthInput,
      pixelCorners: [],
      edge1RealValue: fp.lengthInput,
      edge2RealValue: fp.widthInput,
      edge1Index: 0,
      edge2Index: 1,
      boundary: fp.boundary,
      gates: fp.gates,
      blockedZones: fp.blockedZones,
      selectedOptionId: fp.selectedOptionId,
      customSpots: fp.chosenLayout.spots,
      calibrationNote: fp.calibrationNote,
    };
  }
  return base;
}

// ---------- Scaled SVG Layout & Boundary Renderer ----------

export function ScaledLayoutSvg({
  boundary,
  gates,
  blockedZones,
  lanes,
  spots,
  selectedSpotId,
  spotStatuses,
  dimmedSpotIds,
  onSelectSpot,
  compact = false,
  showGrid = false,
  className,
}: {
  boundary: Point[];
  gates: GateMarker[];
  blockedZones: BlockedZone[];
  lanes?: FloorLayoutOption["lanes"];
  spots?: PlannedSpot[];
  selectedSpotId?: string | null | undefined;
  spotStatuses?: Record<string, SlotVisualStatus> | undefined;
  dimmedSpotIds?: Set<string> | undefined;
  onSelectSpot?: ((spotId: string) => void) | undefined;
  compact?: boolean | undefined;
  showGrid?: boolean | undefined;
  className?: string | undefined;
}) {
  const bounds = getPolygonBounds(boundary);
  const pad = Math.max(1.5, Math.max(bounds.width, bounds.height) * 0.08);
  const vbX = bounds.minX - pad;
  const vbY = bounds.minY - pad;
  const vbW = Math.max(6, bounds.width + pad * 2);
  const vbH = Math.max(6, bounds.height + pad * 2);
  const polyPoints = boundary.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className={cn(
        "h-full w-full select-none rounded-2xl border border-pk-line bg-[#f4f8f6]",
        className,
      )}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Parking layout drawn to scale"
    >
      {showGrid && (
        <defs>
          <pattern id="pkPlanGrid" width="2" height="2" patternUnits="userSpaceOnUse">
            <path d="M 2 0 L 0 0 0 2" fill="none" stroke="#dbe7e2" strokeWidth="0.08" />
          </pattern>
        </defs>
      )}
      {showGrid && <rect x={vbX} y={vbY} width={vbW} height={vbH} fill="url(#pkPlanGrid)" />}

      {/* Boundary polygon */}
      <polygon
        points={polyPoints}
        fill="#ffffff"
        stroke="#15463b"
        strokeWidth={compact ? 0.28 : 0.22}
        strokeLinejoin="round"
      />

      {/* Driving lanes */}
      {lanes?.map((lane) => {
        const fill =
          lane.kind === "bike"
            ? "#eef6f2"
            : lane.kind === "connector"
              ? "#edf2f0"
              : "#f1f4f3";
        const midX = lane.x + lane.width / 2;
        const midY = lane.y + lane.length / 2;
        const arrowLen = Math.min(2.2, (lane.orientation === "horizontal" ? lane.width : lane.length) * 0.22);
        return (
          <g key={lane.id}>
            <rect
              x={lane.x}
              y={lane.y}
              width={Math.max(0, lane.width)}
              height={Math.max(0, lane.length)}
              fill={fill}
              stroke="#d5e2dc"
              strokeDasharray="0.45 0.45"
              strokeWidth={0.1}
            />
            {lane.kind === "car60-oneway" && !compact && arrowLen > 0.7 && (
              <g stroke="#5a726d" strokeWidth={0.14} fill="none" strokeLinecap="round">
                {lane.orientation === "horizontal" ? (
                  <>
                    <line
                      x1={midX - arrowLen / 2}
                      y1={midY}
                      x2={midX + arrowLen / 2}
                      y2={midY}
                    />
                    <polyline
                      points={
                        lane.direction === "reverse"
                          ? `${midX - arrowLen / 2 + 0.45},${midY - 0.35} ${midX - arrowLen / 2},${midY} ${midX - arrowLen / 2 + 0.45},${midY + 0.35}`
                          : `${midX + arrowLen / 2 - 0.45},${midY - 0.35} ${midX + arrowLen / 2},${midY} ${midX + arrowLen / 2 - 0.45},${midY + 0.35}`
                      }
                    />
                  </>
                ) : (
                  <>
                    <line
                      x1={midX}
                      y1={midY - arrowLen / 2}
                      x2={midX}
                      y2={midY + arrowLen / 2}
                    />
                    <polyline
                      points={
                        lane.direction === "reverse"
                          ? `${midX - 0.35},${midY - arrowLen / 2 + 0.45} ${midX},${midY - arrowLen / 2} ${midX + 0.35},${midY - arrowLen / 2 + 0.45}`
                          : `${midX - 0.35},${midY + arrowLen / 2 - 0.45} ${midX},${midY + arrowLen / 2} ${midX + 0.35},${midY + arrowLen / 2 - 0.45}`
                      }
                    />
                  </>
                )}
              </g>
            )}
          </g>
        );
      })}

      {/* Blocked / unusable zones */}
      {blockedZones.map((zone) => (
        <g key={zone.id}>
          <rect
            x={zone.x}
            y={zone.y}
            width={Math.max(0.2, zone.width)}
            height={Math.max(0.2, zone.length)}
            fill="#e5e7eb"
            stroke="#6b7280"
            strokeWidth={0.14}
            strokeDasharray="0.3 0.2"
          />
          {!compact && (
            <text
              x={zone.x + zone.width / 2}
              y={zone.y + zone.length / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={Math.max(0.65, Math.min(1.1, zone.width * 0.22))}
              fontWeight={700}
              fill="#374151"
            >
              {zone.label}
            </text>
          )}
        </g>
      ))}

      {/* Parking spots */}
      {spots?.map((spot) => {
        const isBike = spot.category === "two-wheeler";
        const isSelected = spot.id === selectedSpotId;
        const isDimmed = Boolean(dimmedSpotIds?.has(spot.id));
        const status = spotStatuses?.[spot.code];

        let fill = isBike ? "#d7f3e5" : "#cfe6df";
        let stroke = isBike ? "#1d8c61" : "#15463b";
        if (status === "available") {
          fill = "#d4f4e3";
          stroke = "#1b7e58";
        } else if (status === "occupied") {
          fill = "#fce4e1";
          stroke = "#b9382c";
        } else if (status === "reserved") {
          fill = "#fde8be";
          stroke = "#b77110";
        } else if (status === "blocked") {
          fill = "#e5e9eb";
          stroke = "#5f7073";
        }
        if (isSelected) {
          stroke = "#0f372e";
        }

        return (
          <g
            key={spot.id}
            transform={`translate(${spot.cx}, ${spot.cy}) rotate(${spot.angleDeg})`}
            onClick={() => onSelectSpot?.(spot.id)}
            style={{
              cursor: onSelectSpot ? "pointer" : undefined,
              opacity: isDimmed ? 0.25 : 1,
              transition: "opacity 160ms ease",
            }}
          >
            <rect
              x={-spot.width / 2}
              y={-spot.length / 2}
              width={spot.width}
              height={spot.length}
              rx={0.14}
              fill={fill}
              stroke={stroke}
              strokeWidth={isSelected ? 0.28 : 0.14}
            />
            {!compact && (
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={isBike ? 0.48 : 0.65}
                fontWeight={700}
                fill={isSelected ? "#0f372e" : stroke}
              >
                {spot.code}
              </text>
            )}
          </g>
        );
      })}

      {/* Gates */}
      {gates.map((gate) => {
        const isEntry = gate.kind === "entry";
        const fill = isEntry ? "#15803d" : "#b91c1c";
        return (
          <g key={gate.id}>
            <circle
              cx={gate.x}
              cy={gate.y}
              r={compact ? 0.85 : 0.95}
              fill={fill}
              stroke="#ffffff"
              strokeWidth={0.22}
            />
            {!compact && (
              <text
                x={gate.x}
                y={gate.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={0.72}
                fontWeight={800}
                fill="#ffffff"
              >
                {isEntry ? "E" : "X"}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ---------- Main Wizard Component (Steps 3..7 of Owner Sign-up or Standalone Dashboard Planner) ----------

export interface PlanMyParkingProps {
  /** 1..5 inside this component corresponds to Owner Sign-up Steps 3..7 */
  stepOffset?: number;
  totalSteps?: number;
  ownerName: string;
  ownerPhone: string;
  initialDraft?: PlannerDraft | undefined;
  editingLotId?: string | undefined;
  onBackFromStart?: (() => void) | undefined;
  onSubmitted: (record: SavedOwnerPlanRecord, lot: DemoLot) => void;
}

const PLANNER_STEP_META = [
  { key: "place", title: "Your parking place", desc: "Name, size, and an optional photo." },
  { key: "location", title: "Location", desc: "Find your address and drag the pin to the gate." },
  { key: "rates", title: "Bikes, cars and rates", desc: "Choose space mix and parking charges." },
  { key: "layout", title: "Choose a layout", desc: "Pick from the top 3 drawn to scale." },
  { key: "review", title: "Check details", desc: "Edit any step if needed, then submit." },
] as const;

export function PlanMyParkingFlow({
  stepOffset = 2,
  totalSteps = 7,
  ownerName,
  ownerPhone,
  initialDraft,
  editingLotId,
  onBackFromStart,
  onSubmitted,
}: PlanMyParkingProps) {
  const [step, setStep] = useState(0); // 0..4 => place, location, rates, layout, review
  const [draft, setDraft] = useState<PlannerDraft>(() => initialDraft ?? loadPlannerDraft());
  const [activeFloor, setActiveFloor] = useState<FloorCode>("B1");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Location search state
  const [addrQuery, setAddrQuery] = useState(draft.address);
  const [isSearchingAddr, setIsSearchingAddr] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Layout editor state
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [showSizeEditor, setShowSizeEditor] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeFloors = FLOOR_CODES.slice(0, draft.floorCount);
  const safeFloor = activeFloors.includes(activeFloor) ? activeFloor : activeFloors[0]!;
  const fd = draft.floorDrafts[safeFloor];
  const unitLabel = draft.unit === "ft" ? "ft" : "m";

  const updateDraft = (next: PlannerDraft) => {
    setDraft(next);
    savePlannerDraft(next);
  };

  const updateFloorDraft = (floor: FloorCode, patch: Partial<FloorDraft>) => {
    setDraft((prev) => {
      const next: PlannerDraft = {
        ...prev,
        floorDrafts: {
          ...prev.floorDrafts,
          [floor]: {
            ...prev.floorDrafts[floor],
            ...patch,
          },
        },
      };
      savePlannerDraft(next);
      return next;
    });
  };

  // Generate top 3 layout options for each active floor
  const floorOptionsMap = useMemo(() => {
    const out: Record<FloorCode, FloorLayoutOption[]> = {
      B1: [],
      B2: [],
      B3: [],
    };
    for (const fl of activeFloors) {
      const fDraft = draft.floorDrafts[fl];
      out[fl] = generateTopLayouts({
        floor: fl,
        boundary: fDraft.boundary,
        gates: fDraft.gates,
        blockedZones: fDraft.blockedZones,
        requestedTwoWheelerPercent: draft.twoWheelerPercent,
        dimensions: draft.dimensions,
        tariffs: draft.tariffs,
      });
    }
    return out;
  }, [activeFloors, draft.floorDrafts, draft.twoWheelerPercent, draft.dimensions, draft.tariffs]);

  const currentFloorOptions = floorOptionsMap[safeFloor] ?? [];
  const chosenOptionBase =
    currentFloorOptions.find((o) => o.id === fd.selectedOptionId) ?? currentFloorOptions[0] ?? null;
  const chosenLayout: FloorLayoutOption | null = chosenOptionBase
    ? fd.customSpots
      ? recalcLayoutTotals({ ...chosenOptionBase, spots: fd.customSpots }, draft.tariffs)
      : chosenOptionBase
    : null;

  // Compute usable area for Step 5 allocation preview
  const totalGrossArea = activeFloors.reduce(
    (sum, fl) => sum + getPolygonArea(draft.floorDrafts[fl].boundary),
    0,
  );
  const totalBlockedArea = activeFloors.reduce(
    (sum, fl) =>
      sum + draft.floorDrafts[fl].blockedZones.reduce((a, z) => a + z.width * z.length, 0),
    0,
  );
  const totalUsableArea = Math.max(0, totalGrossArea - totalBlockedArea);
  const overallAllocation = useMemo(
    () => calculateVehicleAllocation(totalUsableArea, draft.twoWheelerPercent),
    [totalUsableArea, draft.twoWheelerPercent],
  );

  // Calibrate polygon preview whenever pixel corners exist
  const calibrationResult = useMemo(() => {
    if (fd.shapeMode !== "polygon" || fd.pixelCorners.length < 3) return null;
    const edge1M = toMetres(fd.edge1RealValue, draft.unit);
    const edge2M = fd.edge2RealValue > 0 ? toMetres(fd.edge2RealValue, draft.unit) : undefined;
    return calibratePolygonFromCorners(
      fd.pixelCorners,
      fd.edge1Index,
      edge1M,
      fd.edge2Index,
      edge2M,
    );
  }, [fd.shapeMode, fd.pixelCorners, fd.edge1RealValue, fd.edge2RealValue, fd.edge1Index, fd.edge2Index, draft.unit]);

  // ---------- Handlers for Step 3 ----------

  const handleRectangleChange = (nextWidthVal: number, nextLengthVal: number, nextUnit = draft.unit) => {
    const wM = toMetres(nextWidthVal, nextUnit);
    const lM = toMetres(nextLengthVal, nextUnit);
    const boundary = makeRectanglePolygon(wM, lM);
    const gates = syncGatesToBoundary(fd.gates, boundary);
    updateFloorDraft(safeFloor, {
      shapeMode: "rectangle",
      widthValue: nextWidthVal,
      lengthValue: nextLengthVal,
      boundary,
      gates,
      customSpots: undefined,
      selectedOptionId: undefined,
    });
  };

  const handleUnitToggle = (nextUnit: LengthUnit) => {
    if (nextUnit === draft.unit) return;
    const nextFloorDrafts = { ...draft.floorDrafts };
    for (const fl of FLOOR_CODES) {
      const f = nextFloorDrafts[fl];
      const wM = toMetres(f.widthValue, draft.unit);
      const lM = toMetres(f.lengthValue, draft.unit);
      const e1M = toMetres(f.edge1RealValue, draft.unit);
      const e2M = toMetres(f.edge2RealValue, draft.unit);
      nextFloorDrafts[fl] = {
        ...f,
        widthValue: Number(fromMetres(wM, nextUnit).toFixed(1)),
        lengthValue: Number(fromMetres(lM, nextUnit).toFixed(1)),
        edge1RealValue: Number(fromMetres(e1M, nextUnit).toFixed(1)),
        edge2RealValue: Number(fromMetres(e2M, nextUnit).toFixed(1)),
      };
    }
    updateDraft({ ...draft, unit: nextUnit, floorDrafts: nextFloorDrafts });
  };

  const handleFloorCountChange = (count: number) => {
    const nextCount = Math.max(1, Math.min(3, count));
    updateDraft({ ...draft, floorCount: nextCount });
    if (!FLOOR_CODES.slice(0, nextCount).includes(activeFloor)) {
      setActiveFloor("B1");
    }
  };

  const handleGateCountChange = (entries: number, exits: number) => {
    const safeEntries = Math.max(1, Math.min(4, entries));
    const safeExits = Math.max(1, Math.min(4, exits));
    const nextFloorDrafts = { ...draft.floorDrafts };
    for (const fl of FLOOR_CODES) {
      const f = nextFloorDrafts[fl];
      nextFloorDrafts[fl] = {
        ...f,
        gates: buildDefaultGates(f.boundary, safeEntries, safeExits),
        customSpots: undefined,
      };
    }
    updateDraft({ ...draft, entryGates: safeEntries, exitGates: safeExits, floorDrafts: nextFloorDrafts });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Please upload a photo or drawing image (JPG, PNG, WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === "string" ? reader.result : undefined;
      if (url) {
        updateFloorDraft(safeFloor, {
          imageDataUrl: url,
          pixelCorners: [],
          calibrationNote: undefined,
        });
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCornerTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    const nextCorners = [...fd.pixelCorners, { x: px, y: py }];
    const edge1M = toMetres(fd.edge1RealValue, draft.unit);
    const edge2M = fd.edge2RealValue > 0 ? toMetres(fd.edge2RealValue, draft.unit) : undefined;
    const cal =
      nextCorners.length >= 3
        ? calibratePolygonFromCorners(nextCorners, 0, edge1M, 1, edge2M)
        : null;
    const nextBoundary = cal && cal.boundary.length >= 3 ? cal.boundary : fd.boundary;
    updateFloorDraft(safeFloor, {
      shapeMode: nextCorners.length >= 3 ? "polygon" : fd.shapeMode,
      pixelCorners: nextCorners,
      boundary: nextBoundary,
      gates: cal && cal.boundary.length >= 3 ? syncGatesToBoundary(fd.gates, nextBoundary) : fd.gates,
      customSpots: undefined,
      selectedOptionId: undefined,
      calibrationNote:
        cal?.accuracyErrorPct !== undefined
          ? `Check side was ${cal.accuracyErrorPct}% off (${cal.edge2PredictedM} m predicted).`
          : undefined,
    });
  };

  const applyCalibrationLengths = (e1Val: number, e2Val: number) => {
    const edge1M = toMetres(e1Val, draft.unit);
    const edge2M = e2Val > 0 ? toMetres(e2Val, draft.unit) : undefined;
    const cal =
      fd.pixelCorners.length >= 3
        ? calibratePolygonFromCorners(fd.pixelCorners, fd.edge1Index, edge1M, fd.edge2Index, edge2M)
        : null;
    const nextBoundary = cal && cal.boundary.length >= 3 ? cal.boundary : fd.boundary;
    updateFloorDraft(safeFloor, {
      edge1RealValue: e1Val,
      edge2RealValue: e2Val,
      boundary: nextBoundary,
      gates: cal && cal.boundary.length >= 3 ? syncGatesToBoundary(fd.gates, nextBoundary) : fd.gates,
      customSpots: undefined,
      selectedOptionId: undefined,
      calibrationNote:
        cal?.accuracyErrorPct !== undefined
          ? `Check side was ${cal.accuracyErrorPct}% off (${cal.edge2PredictedM} m predicted).`
          : undefined,
    });
  };

  // ---------- Handlers for Step 4 (Location) ----------

  const handleAddressSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = addrQuery.trim();
    if (q.length < 2) {
      setErrorMsg("Enter a street, area, or city to search.");
      return;
    }
    setIsSearchingAddr(true);
    setErrorMsg(null);
    try {
      const results = await geocodeLocation(q);
      if (results.length === 0) {
        setErrorMsg(`Couldn't find "${q}". Try adding your city name.`);
      } else {
        const top = results[0]!;
        setAddrQuery(top.shortName);
        updateDraft({ ...draft, address: top.label, lat: top.lat, lng: top.lng });
        toast.success("Location updated — drag the pin to your gate.");
      }
    } catch {
      setErrorMsg("Address search didn't respond. Try again or drag the pin on the map.");
    } finally {
      setIsSearchingAddr(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMsg("Location access is not available here. Search your address instead.");
      return;
    }
    setIsLocating(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const readable = await reverseGeocode(lat, lng);
        setAddrQuery(readable);
        updateDraft({ ...draft, address: readable, lat, lng });
        setIsLocating(false);
        toast.success("Found your location — drag the pin if needed.");
      },
      () => {
        setIsLocating(false);
        setErrorMsg("Could not get your location. Search your address above.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handlePinDrag = async (lat: number, lng: number) => {
    updateDraft({ ...draft, lat, lng });
    try {
      const readable = await reverseGeocode(lat, lng);
      setAddrQuery(readable);
      updateDraft({ ...draft, lat, lng, address: readable });
    } catch {
      // keep coords
    }
  };

  // ---------- Handlers for Step 6 (Spot move / remove) ----------

  const handleNudgeSelectedSpot = (dx: number, dy: number) => {
    if (!chosenLayout || !selectedSpotId) return;
    const target = chosenLayout.spots.find((s) => s.id === selectedSpotId);
    if (!target) return;
    const moved: PlannedSpot = {
      ...target,
      cx: Number((target.cx + dx).toFixed(2)),
      cy: Number((target.cy + dy).toFixed(2)),
    };
    if (!isSpotInsideBoundary(moved, fd.boundary)) {
      toast.error("That spot would cross outside your parking boundary.");
      return;
    }
    if (fd.blockedZones.some((z) => spotOverlapsBlockedZone(moved, z))) {
      toast.error("That spot would overlap an area marked not usable.");
      return;
    }
    if (chosenLayout.spots.some((s) => s.id !== target.id && spotsOverlap(moved, s))) {
      toast.error("That spot would overlap another parking spot.");
      return;
    }
    const nextSpots = chosenLayout.spots.map((s) => (s.id === target.id ? moved : s));
    updateFloorDraft(safeFloor, { selectedOptionId: chosenLayout.id, customSpots: nextSpots });
  };

  const handleRemoveSelectedSpot = () => {
    if (!chosenLayout || !selectedSpotId) return;
    const nextSpots = chosenLayout.spots.filter((s) => s.id !== selectedSpotId);
    updateFloorDraft(safeFloor, { selectedOptionId: chosenLayout.id, customSpots: nextSpots });
    setSelectedSpotId(null);
    toast.success("Spot removed from layout.");
  };

  const handleResetFloorLayout = () => {
    updateFloorDraft(safeFloor, { customSpots: undefined });
    setSelectedSpotId(null);
    toast.success("Layout reset to automatic plan.");
  };

  // ---------- Step Validation & Navigation ----------

  const validateCurrentStep = (): boolean => {
    setErrorMsg(null);
    if (step === 0) {
      if (draft.placeName.trim().length < 2) {
        setErrorMsg("Enter a name for your parking place.");
        return false;
      }
      for (const fl of activeFloors) {
        const f = draft.floorDrafts[fl];
        const area = getPolygonArea(f.boundary);
        if (f.shapeMode === "polygon" && f.pixelCorners.length < 3) {
          setErrorMsg(`Floor ${fl}: tap at least 3 corners on your photo or drawing.`);
          return false;
        }
        if (area < 15) {
          setErrorMsg(`Floor ${fl}: size is too small. Enter at least 5 m × 3 m (about 16 ft × 10 ft).`);
          return false;
        }
      }
    }
    if (step === 1) {
      if (draft.address.trim().length < 3) {
        setErrorMsg("Search your address or use your current location.");
        return false;
      }
    }
    if (step === 2) {
      if (
        draft.tariffs["two-wheeler"].baseAmount <= 0 ||
        draft.tariffs["four-wheeler"].baseAmount <= 0
      ) {
        setErrorMsg("Enter parking charges above ₹0 for both bikes and cars.");
        return false;
      }
    }
    if (step === 3) {
      const anySpot = activeFloors.some((fl) => {
        const opts = floorOptionsMap[fl] ?? [];
        const fDraft = draft.floorDrafts[fl];
        const picked = opts.find((o) => o.id === fDraft.selectedOptionId) ?? opts[0];
        const count = fDraft.customSpots ? fDraft.customSpots.length : picked?.spots.length ?? 0;
        return count > 0;
      });
      if (!anySpot) {
        setErrorMsg("No spots fit yet. Try a bigger size, smaller lane width, or remove a blocked area.");
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(4, s + 1));
  };

  const handleBack = () => {
    setErrorMsg(null);
    if (step === 0) {
      onBackFromStart?.();
      return;
    }
    setStep((s) => s - 1);
  };

  const handleSubmit = () => {
    if (!validateCurrentStep()) return;

    const floorPlans: SavedFloorPlan[] = activeFloors.map((fl) => {
      const fDraft = draft.floorDrafts[fl];
      const opts = floorOptionsMap[fl] ?? [];
      const baseOpt = opts.find((o) => o.id === fDraft.selectedOptionId) ?? opts[0]!;
      const finalOpt = fDraft.customSpots
        ? recalcLayoutTotals({ ...baseOpt, spots: fDraft.customSpots }, draft.tariffs)
        : baseOpt;
      return {
        floor: fl,
        shapeMode: fDraft.shapeMode,
        lengthInput: fDraft.lengthValue,
        widthInput: fDraft.widthValue,
        boundary: fDraft.boundary,
        gates: fDraft.gates,
        blockedZones: fDraft.blockedZones,
        selectedOptionId: finalOpt.id,
        chosenLayout: finalOpt,
        referenceImage: fDraft.imageDataUrl,
        calibrationNote: fDraft.calibrationNote,
      };
    });

    const lotId = editingLotId ?? `owner-plan-${Date.now()}`;
    const record: SavedOwnerPlanRecord = {
      lotId,
      placeName: draft.placeName.trim(),
      placeType: draft.placeType,
      landmark: draft.landmark.trim(),
      address: draft.address.trim(),
      lat: draft.lat,
      lng: draft.lng,
      floorCount: draft.floorCount,
      entryGates: draft.entryGates,
      exitGates: draft.exitGates,
      twoWheelerPercent: Math.min(60, draft.twoWheelerPercent),
      dimensions: draft.dimensions,
      tariffs: draft.tariffs,
      floorPlans,
      submittedAt: new Date().toISOString(),
      status: "Waiting for approval",
    };

    const convertedSlots = convertPlanToDemoSlots(lotId, floorPlans);
    const shortArea = draft.landmark.trim() || draft.address.split(",")[0]?.trim() || "New area";
    const lot: DemoLot = {
      ...DEMO_LOTS[0]!,
      id: lotId,
      name: record.placeName,
      area: shortArea,
      city: "India",
      address: record.landmark ? `${record.address} (near ${record.landmark})` : record.address,
      distanceKm: 0.4,
      driveMins: 2,
      walkMins: 5,
      hours: "Open 24×7",
      is24x7: true,
      lat: record.lat,
      lng: record.lng,
      tariffs: record.tariffs,
      twoWheelerPercent: record.twoWheelerPercent,
      floors: activeFloors,
      gateName: `${record.entryGates} entry · ${record.exitGates} exit`,
      verificationStatus: "Pending review",
      ownerName: ownerName.trim() || "Owner",
      ownerPhone: ownerPhone,
      slots: convertedSlots,
    } as DemoLot;

    saveOwnerPlanRecord(record);
    saveCustomOwnerLot(lot);
    clearPlannerDraft();
    toast.success(`${record.placeName} sent for approval.`);
    onSubmitted(record, lot);
  };

  // Review totals
  const reviewSummary = useMemo(() => {
    let bikes = 0;
    let cars = 0;
    let fullBase = 0;
    let fullMax = 0;
    for (const fl of activeFloors) {
      const fDraft = draft.floorDrafts[fl];
      const opts = floorOptionsMap[fl] ?? [];
      const baseOpt = opts.find((o) => o.id === fDraft.selectedOptionId) ?? opts[0];
      if (!baseOpt) continue;
      const finalOpt = fDraft.customSpots
        ? recalcLayoutTotals({ ...baseOpt, spots: fDraft.customSpots }, draft.tariffs)
        : baseOpt;
      bikes += finalOpt.bikeCount;
      cars += finalOpt.carCount;
      fullBase += finalOpt.totalEarningsBase;
      fullMax += finalOpt.totalEarningsDailyMax;
    }
    return { bikes, cars, fullBase, fullMax };
  }, [activeFloors, draft.floorDrafts, draft.tariffs, floorOptionsMap]);

  const currentMeta = PLANNER_STEP_META[step]!;
  const globalStepNum = stepOffset + step + 1;

  return (
    <div className="space-y-5">
      {/* Progress bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-pk-muted">
          <span>
            Step {globalStepNum} of {totalSteps}
          </span>
          <span>{currentMeta.title}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {Array.from({ length: totalSteps }, (_, idx) => (
            <span
              key={idx}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                idx + 1 <= globalStepNum ? "bg-pk-green-dark" : "bg-pk-line",
              )}
            />
          ))}
        </div>
      </div>

      {/* Heading */}
      <div>
        <h2 className="text-xl font-bold tracking-[-0.02em] text-pk-ink sm:text-2xl">
          {currentMeta.title}
        </h2>
        <p className="mt-1 text-sm text-pk-muted">{currentMeta.desc}</p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-slot-occupied/40 bg-slot-occupied-bg/80 px-4 py-3 text-xs font-medium text-slot-occupied"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ---------------- STEP 3: YOUR PARKING PLACE ---------------- */}
      {step === 0 && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="plan-place-name">Place name</Label>
              <Input
                id="plan-place-name"
                value={draft.placeName}
                onChange={(e) => updateDraft({ ...draft, placeName: e.target.value })}
                placeholder="e.g. Metro Plaza Parking"
                className="h-11 rounded-xl"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label>Type of place</Label>
              <div className="flex flex-wrap gap-2">
                {PLACE_TYPES.map((pt) => (
                  <button
                    key={pt.value}
                    type="button"
                    onClick={() => updateDraft({ ...draft, placeType: pt.value })}
                    className={cn(
                      "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                      draft.placeType === pt.value
                        ? "border-pk-green-dark bg-pk-green-dark text-white"
                        : "border-pk-line bg-white text-pk-muted hover:border-pk-green",
                    )}
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-floors">Floors</Label>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleFloorCountChange(num)}
                    className={cn(
                      "h-10 rounded-xl border text-xs font-bold transition cursor-pointer",
                      draft.floorCount === num
                        ? "border-pk-green bg-pk-pale text-pk-green-dark"
                        : "border-pk-line bg-white text-pk-muted",
                    )}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="plan-entry">Entry gates</Label>
                <Input
                  id="plan-entry"
                  type="number"
                  min={1}
                  max={4}
                  value={draft.entryGates}
                  onChange={(e) =>
                    handleGateCountChange(Number(e.target.value) || 1, draft.exitGates)
                  }
                  className="h-10 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-exit">Exit gates</Label>
                <Input
                  id="plan-exit"
                  type="number"
                  min={1}
                  max={4}
                  value={draft.exitGates}
                  onChange={(e) =>
                    handleGateCountChange(draft.entryGates, Number(e.target.value) || 1)
                  }
                  className="h-10 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Floor switcher + Unit toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pk-line pt-4">
            <div className="flex items-center gap-1.5">
              {activeFloors.map((fl) => (
                <button
                  key={fl}
                  type="button"
                  onClick={() => setActiveFloor(fl)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                    safeFloor === fl
                      ? "bg-pk-green-dark text-white"
                      : "border border-pk-line bg-white text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <Layers3 className="h-3 w-3" /> Floor {fl}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-full border border-pk-line bg-pk-canvas p-0.5">
              {(["m", "ft"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleUnitToggle(u)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer",
                    draft.unit === u ? "bg-pk-green-dark text-white" : "text-pk-muted",
                  )}
                >
                  {u === "m" ? "Metres" : "Feet"}
                </button>
              ))}
            </div>
          </div>

          {/* Simple dimensions input */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-pk-line bg-pk-canvas/60 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="rect-width">Width ({unitLabel})</Label>
              <Input
                id="rect-width"
                type="number"
                step="any"
                min={1}
                value={fd.widthValue}
                onChange={(e) =>
                  handleRectangleChange(Number(e.target.value) || 0, fd.lengthValue)
                }
                className="h-10 rounded-xl bg-white"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rect-length">Length ({unitLabel})</Label>
              <Input
                id="rect-length"
                type="number"
                step="any"
                min={1}
                value={fd.lengthValue}
                onChange={(e) =>
                  handleRectangleChange(fd.widthValue, Number(e.target.value) || 0)
                }
                className="h-10 rounded-xl bg-white"
              />
            </div>
            <p className="col-span-2 text-xs text-pk-muted">
              Floor {safeFloor} area:{" "}
              <strong className="text-pk-ink">
                {Math.round(getPolygonArea(fd.boundary))} sq.m
              </strong>{" "}
              ({Math.round(getPolygonArea(fd.boundary) * 10.7639)} sq.ft)
            </p>
          </div>

          {/* Compact photo / drawing upload — only shows image after upload */}
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-dashed border-pk-green/60 bg-white px-4 text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale/50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                {fd.imageDataUrl ? "Change photo" : "Upload photo or drawing (optional)"}
              </button>

              {fd.imageDataUrl && (
                <div className="flex items-center gap-1.5">
                  {fd.pixelCorners.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = fd.pixelCorners.slice(0, -1);
                        updateFloorDraft(safeFloor, {
                          pixelCorners: next,
                          shapeMode: next.length >= 3 ? "polygon" : "rectangle",
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-pk-line bg-white px-2.5 py-1 text-[11px] font-semibold text-pk-ink cursor-pointer"
                    >
                      <Undo2 className="h-3 w-3" /> Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const rect = makeRectanglePolygon(
                        toMetres(fd.widthValue, draft.unit),
                        toMetres(fd.lengthValue, draft.unit),
                      );
                      updateFloorDraft(safeFloor, {
                        imageDataUrl: undefined,
                        pixelCorners: [],
                        shapeMode: "rectangle",
                        boundary: rect,
                        gates: syncGatesToBoundary(fd.gates, rect),
                        calibrationNote: undefined,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-pk-line bg-white px-2.5 py-1 text-[11px] font-semibold text-slot-occupied cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                </div>
              )}
            </div>

            {fd.imageDataUrl && (
              <div className="space-y-3 rounded-2xl border border-pk-line bg-pk-canvas/60 p-3">
                <div
                  onClick={handleCornerTap}
                  className="relative max-h-72 w-full overflow-hidden rounded-xl border border-pk-line bg-white cursor-crosshair"
                >
                  <img
                    src={fd.imageDataUrl}
                    alt="Uploaded parking layout"
                    className="max-h-72 w-full object-contain pointer-events-none"
                  />
                  {fd.pixelCorners.length > 0 && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      {fd.pixelCorners.length >= 2 && (
                        <polygon
                          points={fd.pixelCorners.map((p) => `${p.x},${p.y}`).join(" ")}
                          fill="rgba(47,125,105,0.16)"
                          stroke="#15463b"
                          strokeWidth={0.8}
                        />
                      )}
                      {fd.pixelCorners.map((p, idx) => (
                        <g key={idx}>
                          <circle cx={p.x} cy={p.y} r={2.2} fill="#15463b" stroke="#fff" strokeWidth={0.6} />
                          <text
                            x={p.x}
                            y={p.y - 3.2}
                            textAnchor="middle"
                            fontSize={3.6}
                            fontWeight={800}
                            fill="#15463b"
                          >
                            {idx + 1}
                          </text>
                        </g>
                      ))}
                    </svg>
                  )}
                </div>

                {fd.pixelCorners.length < 3 && (
                  <p className="text-[11px] text-pk-muted">
                    Optional: tap each corner on the image to measure an irregular shape, or leave it and use the width and length above.
                  </p>
                )}

                {fd.pixelCorners.length >= 3 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="edge-1" className="text-xs">
                        Side 1–2 real length ({unitLabel})
                      </Label>
                      <Input
                        id="edge-1"
                        type="number"
                        step="any"
                        min={1}
                        value={fd.edge1RealValue}
                        onChange={(e) =>
                          applyCalibrationLengths(Number(e.target.value) || 1, fd.edge2RealValue)
                        }
                        className="h-9 rounded-xl bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edge-2" className="text-xs">
                        Side 2–3 check length ({unitLabel})
                      </Label>
                      <Input
                        id="edge-2"
                        type="number"
                        step="any"
                        min={0}
                        value={fd.edge2RealValue}
                        onChange={(e) =>
                          applyCalibrationLengths(fd.edge1RealValue, Number(e.target.value) || 0)
                        }
                        className="h-9 rounded-xl bg-white"
                      />
                    </div>

                    {calibrationResult && calibrationResult.accuracyStatus !== "unchecked" && (
                      <p
                        className={cn(
                          "sm:col-span-2 rounded-xl px-3 py-2 text-[11px] font-semibold",
                          calibrationResult.accuracyStatus === "good"
                            ? "bg-slot-available-bg text-slot-available"
                            : "bg-slot-reserved-bg text-slot-reserved",
                        )}
                      >
                        {calibrationResult.accuracyStatus === "good"
                          ? `Looks accurate! Side 2–3 matches within ${calibrationResult.accuracyErrorPct}% (~${calibrationResult.edge2PredictedM} m).`
                          : `Double-check measurements: Side 2–3 looks like ~${calibrationResult.edge2PredictedM} m (${calibrationResult.accuracyErrorPct}% off).`}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- STEP 4: LOCATION ---------------- */}
      {step === 1 && (
        <div className="space-y-4">
          <form onSubmit={handleAddressSearch} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pk-green" />
              <Input
                value={addrQuery}
                onChange={(e) => setAddrQuery(e.target.value)}
                placeholder="Search street, area, or city"
                className="h-11 rounded-xl pl-10"
              />
            </div>
            <button
              type="submit"
              disabled={isSearchingAddr}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-pk-green-dark px-5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              {isSearchingAddr ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Search
            </button>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={isLocating}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-pk-line bg-pk-pale/70 px-4 text-xs font-semibold text-pk-green-dark disabled:opacity-60 cursor-pointer"
            >
              <Crosshair className={cn("h-3.5 w-3.5", isLocating && "animate-spin")} />
              {isLocating ? "Finding..." : "Use my current location"}
            </button>
          </form>

          <div className="relative h-[300px] overflow-hidden rounded-3xl border border-pk-line sm:h-[340px]">
            <ParkKaroMap
              lots={[]}
              vehicle="four-wheeler"
              centerLocation={{ lat: draft.lat, lng: draft.lng, label: draft.address || "Drag pin" }}
              draggablePin
              hideParkingPins
              onPinChange={(lat, lng) => void handlePinDrag(lat, lng)}
              showControls
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1000] bg-white/92 px-4 py-2 text-[11px] font-medium text-pk-ink backdrop-blur-xs">
              Drag the pin to your exact entry gate ({draft.lat.toFixed(4)}, {draft.lng.toFixed(4)})
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan-landmark">Nearby landmark</Label>
            <Input
              id="plan-landmark"
              value={draft.landmark}
              onChange={(e) => updateDraft({ ...draft, landmark: e.target.value })}
              placeholder="e.g. Opposite Metro Gate 2"
              className="h-11 rounded-xl"
            />
          </div>
        </div>
      )}

      {/* ---------------- STEP 5: BIKES, CARS & RATES ---------------- */}
      {step === 2 && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-pk-line bg-white p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-bold text-pk-ink">Space for bikes and cars</Label>
              <span className="rounded-full bg-pk-pale px-2.5 py-0.5 text-[11px] font-semibold text-pk-green-dark">
                Bikes max 60%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "more-cars", label: "More cars", pct: MIX_PRESET_PERCENT["more-cars"] },
                  { id: "equal", label: "Equal", pct: MIX_PRESET_PERCENT.equal },
                  { id: "more-bikes", label: "More bikes", pct: MIX_PRESET_PERCENT["more-bikes"] },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updateDraft({
                      ...draft,
                      mixPreset: preset.id,
                      twoWheelerPercent: preset.pct,
                    })
                  }
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-xs font-semibold transition cursor-pointer",
                    draft.mixPreset === preset.id
                      ? "border-pk-green-dark bg-pk-green-dark text-white"
                      : "border-pk-line bg-pk-canvas text-pk-ink hover:border-pk-green",
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-pk-green-dark">Bikes: {overallAllocation.twoWheelerPercent}%</span>
                <span className="text-pk-muted">Cars: {100 - overallAllocation.twoWheelerPercent}%</span>
              </div>
              <Slider
                value={[draft.twoWheelerPercent]}
                min={0}
                max={60}
                step={5}
                onValueChange={(vals) =>
                  updateDraft({
                    ...draft,
                    mixPreset: "custom",
                    twoWheelerPercent: Math.min(60, vals[0] ?? 40),
                  })
                }
              />
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-pk-line">
                <div
                  className="bg-pk-green transition-all"
                  style={{ width: `${overallAllocation.twoWheelerPercent}%` }}
                />
                <div
                  className="bg-pk-green-dark transition-all"
                  style={{ width: `${100 - overallAllocation.twoWheelerPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-pk-muted">
                Total usable area: <strong className="text-pk-ink">{Math.round(totalUsableArea)} sq.m</strong> ·{" "}
                Rough max before lanes: {overallAllocation.twoWheelerCapacity} bikes /{" "}
                {overallAllocation.fourWheelerCapacity} cars
              </p>
            </div>
          </div>

          {/* Bike & Car parking charges */}
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                { key: "two-wheeler", label: "Bike charges", Icon: Bike },
                { key: "four-wheeler", label: "Car charges", Icon: CarFront },
              ] as const
            ).map(({ key, label, Icon }) => {
              const t = draft.tariffs[key];
              return (
                <div key={key} className="space-y-3 rounded-2xl border border-pk-line bg-white p-4">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-pk-ink">
                    <Icon className="h-4 w-4 text-pk-green" /> {label}
                  </p>
                  <div className="space-y-2">
                    <div>
                      <Label className="text-[11px] text-pk-muted">
                        Price for first {t.baseHours} {t.baseHours === 1 ? "hour" : "hours"} (₹)
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        value={t.baseAmount}
                        onChange={(e) =>
                          updateDraft({
                            ...draft,
                            tariffs: {
                              ...draft.tariffs,
                              [key]: { ...t, baseAmount: Number(e.target.value) || 0 },
                            },
                          })
                        }
                        className="mt-1 h-9 rounded-lg text-xs font-semibold"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px] text-pk-muted">Each extra hour (₹)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={t.additionalHourAmount}
                          onChange={(e) =>
                            updateDraft({
                              ...draft,
                              tariffs: {
                                ...draft.tariffs,
                                [key]: { ...t, additionalHourAmount: Number(e.target.value) || 0 },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-lg text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-pk-muted">Most in a day (₹)</Label>
                        <Input
                          type="number"
                          min={1}
                          value={t.dailyMaximum}
                          onChange={(e) =>
                            updateDraft({
                              ...draft,
                              tariffs: {
                                ...draft.tariffs,
                                [key]: { ...t, dailyMaximum: Number(e.target.value) || 0 },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-lg text-xs font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------------- STEP 6: CHOOSE A LAYOUT ---------------- */}
      {step === 3 && (
        <div className="space-y-4">
          {/* Required disclaimer */}
          <div className="rounded-2xl border border-slot-reserved/40 bg-slot-reserved-bg/70 px-4 py-2.5 text-xs font-semibold text-pk-ink">
            {PLANNER_DISCLAIMER}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {activeFloors.map((fl) => (
                <button
                  key={fl}
                  type="button"
                  onClick={() => {
                    setActiveFloor(fl);
                    setSelectedSpotId(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                    safeFloor === fl
                      ? "bg-pk-green-dark text-white"
                      : "border border-pk-line bg-white text-pk-muted",
                  )}
                >
                  <Layers3 className="h-3 w-3" /> Floor {fl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowSizeEditor((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-white px-3.5 py-1.5 text-xs font-semibold text-pk-ink hover:border-pk-green cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {showSizeEditor ? "Hide sizes" : "Edit spot & lane sizes"}
            </button>
          </div>

          {showSizeEditor && (
            <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-pk-line bg-white p-4 text-xs sm:grid-cols-4">
              {(
                [
                  { key: "carWidth", label: "Car width (m)" },
                  { key: "carLength", label: "Car length (m)" },
                  { key: "bikeWidth", label: "Bike width (m)" },
                  { key: "bikeLength", label: "Bike length (m)" },
                  { key: "lane90", label: "90° lane (m)" },
                  { key: "lane60", label: "60° one-way lane (m)" },
                  { key: "bikeLane", label: "Bike lane (m)" },
                ] as const
              ).map((item) => (
                <div key={item.key}>
                  <Label className="text-[10px] text-pk-muted">{item.label}</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min={0.8}
                    value={draft.dimensions[item.key]}
                    onChange={(e) => {
                      const val = Number(e.target.value) || draft.dimensions[item.key];
                      updateDraft({
                        ...draft,
                        dimensions: { ...draft.dimensions, [item.key]: val },
                        floorDrafts: {
                          ...draft.floorDrafts,
                          [safeFloor]: { ...fd, customSpots: undefined },
                        },
                      });
                    }}
                    className="mt-1 h-8 rounded-lg text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Top 3 Layout Options */}
          <div className="grid gap-3 md:grid-cols-3">
            {currentFloorOptions.map((opt, idx) => {
              const isSelected = chosenOptionBase?.id === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    updateFloorDraft(safeFloor, {
                      selectedOptionId: opt.id,
                      customSpots: undefined,
                    });
                    setSelectedSpotId(null);
                  }}
                  className={cn(
                    "flex flex-col rounded-2xl border bg-white p-3 text-left transition cursor-pointer",
                    isSelected
                      ? "border-pk-green-dark ring-2 ring-pk-green/25"
                      : "border-pk-line hover:border-pk-green/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-pk-pale px-2 py-0.5 text-[10px] font-bold text-pk-green-dark">
                      {idx === 0 ? "Best match" : `Option ${idx + 1}`}
                    </span>
                    {opt.oneWay && (
                      <span className="text-[10px] font-semibold text-pk-muted">One-way</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-pk-ink">{opt.title}</p>

                  <div className="mt-2 aspect-[4/3] w-full">
                    <ScaledLayoutSvg
                      boundary={fd.boundary}
                      gates={fd.gates}
                      blockedZones={fd.blockedZones}
                      lanes={opt.lanes}
                      spots={opt.spots}
                      compact
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-pk-ink">
                    <span>{opt.bikeCount} bikes</span>
                    <span>{opt.carCount} cars</span>
                  </div>
                  <p className="mt-1 text-[11px] text-pk-muted">
                    Full for {draft.tariffs["four-wheeler"].baseHours}h:{" "}
                    <strong className="text-pk-green-dark">
                      {formatCurrency(opt.totalEarningsBase)}
                    </strong>
                  </p>
                </button>
              );
            })}
          </div>

          {/* Interactive Selected Layout Preview (tap any spot to move or remove) */}
          {chosenLayout && (
            <div className="space-y-3 rounded-3xl border border-pk-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-pk-ink">
                    Floor {safeFloor}: {chosenLayout.title}
                  </h3>
                  <p className="text-xs text-pk-muted">
                    Tap any spot to move or remove it. {chosenLayout.bikeCount} bikes ·{" "}
                    {chosenLayout.carCount} cars · Full day max:{" "}
                    <strong className="text-pk-ink">
                      {formatCurrency(chosenLayout.totalEarningsDailyMax)}
                    </strong>
                  </p>
                </div>
                {fd.customSpots && (
                  <button
                    type="button"
                    onClick={handleResetFloorLayout}
                    className="inline-flex items-center gap-1 rounded-full border border-pk-line px-3 py-1 text-[11px] font-semibold text-pk-ink hover:bg-pk-canvas cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset layout
                  </button>
                )}
              </div>

              <div className="aspect-[16/10] w-full">
                <ScaledLayoutSvg
                  boundary={fd.boundary}
                  gates={fd.gates}
                  blockedZones={fd.blockedZones}
                  lanes={chosenLayout.lanes}
                  spots={chosenLayout.spots}
                  selectedSpotId={selectedSpotId}
                  onSelectSpot={(id) => setSelectedSpotId(id)}
                />
              </div>

              {selectedSpotId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slot-reserved/40 bg-slot-reserved-bg/55 p-3 text-xs">
                  <span className="font-bold text-pk-ink">
                    Selected spot:{" "}
                    {chosenLayout.spots.find((s) => s.id === selectedSpotId)?.code}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Move left"
                      onClick={() => handleNudgeSelectedSpot(-0.5, 0)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move up"
                      onClick={() => handleNudgeSelectedSpot(0, -0.5)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move down"
                      onClick={() => handleNudgeSelectedSpot(0, 0.5)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move right"
                      onClick={() => handleNudgeSelectedSpot(0.5, 0)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-pk-line bg-white hover:bg-pk-pale cursor-pointer"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveSelectedSpot}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-slot-occupied px-3 font-semibold text-white cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              )}

              {chosenLayout.warnings.length > 0 && (
                <ul className="space-y-1 text-[11px] text-pk-muted">
                  {chosenLayout.warnings.map((w) => (
                    <li key={w}>• {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------------- STEP 7: REVIEW & SUBMIT ---------------- */}
      {step === 4 && (
        <div className="space-y-3">
          {[
            {
              stepIdx: 0,
              label: "Your parking place",
              lines: [
                `${draft.placeName} (${draft.placeType})`,
                `${draft.floorCount} floor(s) · ${draft.entryGates} entry · ${draft.exitGates} exit · ${Math.round(totalGrossArea)} sq.m total`,
              ],
            },
            {
              stepIdx: 1,
              label: "Location",
              lines: [
                draft.address,
                draft.landmark ? `Landmark: ${draft.landmark}` : `Pin: ${draft.lat.toFixed(4)}, ${draft.lng.toFixed(4)}`,
              ],
            },
            {
              stepIdx: 2,
              label: "Bikes, cars and rates",
              lines: [
                `Space: ${overallAllocation.twoWheelerPercent}% bikes · ${100 - overallAllocation.twoWheelerPercent}% cars`,
                `Bike: ₹${draft.tariffs["two-wheeler"].baseAmount} for first ${draft.tariffs["two-wheeler"].baseHours}h · Car: ₹${draft.tariffs["four-wheeler"].baseAmount} for first ${draft.tariffs["four-wheeler"].baseHours}h`,
              ],
            },
            {
              stepIdx: 3,
              label: "Chosen layout",
              lines: [
                `${reviewSummary.bikes} bikes · ${reviewSummary.cars} cars across ${draft.floorCount} floor(s)`,
                `Estimated earnings when full: ${formatCurrency(reviewSummary.fullBase)} (first charge) · ${formatCurrency(reviewSummary.fullMax)} (day max)`,
              ],
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-start justify-between gap-3 rounded-2xl border border-pk-line bg-white p-4"
            >
              <div>
                <p className="text-xs font-bold text-pk-ink">{item.label}</p>
                {item.lines.map((line) => (
                  <p key={line} className="mt-1 text-xs text-pk-muted">
                    {line}
                  </p>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setStep(item.stepIdx)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-pk-line px-3 py-1 text-[11px] font-semibold text-pk-green-dark hover:bg-pk-pale cursor-pointer"
              >
                <Edit3 className="h-3 w-3" /> Edit
              </button>
            </div>
          ))}

          <p className="rounded-2xl border border-pk-line bg-pk-pale/50 px-4 py-3 text-xs text-pk-ink">
            After you submit, your place shows as <strong>Waiting for approval</strong> on your dashboard and in Admin verification. Once approved, drivers see your chosen layout.
          </p>
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-pk-muted">
            <MapPin className="h-3.5 w-3.5 text-pk-green" /> {PLANNER_DISCLAIMER}
          </p>
        </div>
      )}

      {/* Navigation buttons */}
      <div className="flex items-center justify-between gap-3 border-t border-pk-line pt-4">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex h-11 items-center gap-1.5 rounded-full border border-pk-line bg-white px-5 text-xs font-semibold text-pk-ink hover:bg-pk-canvas cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        {step < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            className="pk-btn-gradient inline-flex h-11 items-center gap-1.5 rounded-full px-6 text-xs font-semibold text-white cursor-pointer"
          >
            Next
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            className="pk-btn-gradient inline-flex h-11 items-center gap-1.5 rounded-full px-6 text-xs font-semibold text-white cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            Submit for approval
          </button>
        )}
      </div>
    </div>
  );
}
