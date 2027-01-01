import {
  calculateVehicleAllocation,
  type Tariff,
  VEHICLE_BAY_DIMENSIONS,
  type VehicleCategory,
} from "./parking-domain";
import type { DemoSlot, FloorCode } from "./parkkaro-data";

export type LengthUnit = "m" | "ft";
export type ShapeMode = "rectangle" | "polygon";
export type PlaceType = "mall" | "office" | "empty land" | "home" | "other";
export type MixPreset = "more-cars" | "equal" | "more-bikes" | "custom";

export interface Point {
  x: number;
  y: number;
}

export interface PlannerDimensions {
  carWidth: number;
  carLength: number;
  bikeWidth: number;
  bikeLength: number;
  lane90: number;
  lane60: number;
  bikeLane: number;
}

export interface GateMarker {
  id: string;
  kind: "entry" | "exit";
  edgeIndex: number;
  ratio: number; // 0.05..0.95 along boundary edge
  x: number;
  y: number;
  widthM: number;
}

export interface BlockedZone {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  length: number;
}

export interface PlannedLane {
  id: string;
  x: number;
  y: number;
  width: number;
  length: number;
  orientation: "horizontal" | "vertical";
  kind: "car90" | "car60-oneway" | "bike" | "connector";
  direction?: "forward" | "reverse" | undefined;
}

export interface PlannedSpot {
  id: string;
  floor: FloorCode;
  code: string;
  category: VehicleCategory;
  cx: number;
  cy: number;
  width: number; // across stall
  length: number; // stall depth
  angleDeg: number; // 0 = stall depth points +Y, 90 = stall depth points +X, etc.
  rowIndex: number;
  zone: string;
  connectedToGate: boolean;
}

export interface FloorLayoutOption {
  id: string;
  strategy: "90-h" | "90-v" | "60-h" | "60-v";
  title: string;
  subtitle: string;
  angleDeg: 90 | 60;
  orientation: "horizontal" | "vertical";
  oneWay: boolean;
  spots: PlannedSpot[];
  lanes: PlannedLane[];
  bikeCount: number;
  carCount: number;
  bikeEarningsBase: number;
  carEarningsBase: number;
  totalEarningsBase: number;
  totalEarningsDailyMax: number;
  grossAreaSqm: number;
  usableAreaSqm: number;
  blockedAreaSqm: number;
  twoWheelerPercentActual: number;
  allConnected: boolean;
  allocation: ReturnType<typeof calculateVehicleAllocation>;
  warnings: string[];
}

export interface FloorPlanInput {
  floor: FloorCode;
  boundary: Point[]; // closed polygon in metres (CCW or CW)
  gates: GateMarker[];
  blockedZones: BlockedZone[];
  requestedTwoWheelerPercent: number;
  dimensions: PlannerDimensions;
  tariffs: Record<VehicleCategory, Tariff>;
}

export interface SavedFloorPlan {
  floor: FloorCode;
  shapeMode: ShapeMode;
  lengthInput: number;
  widthInput: number;
  boundary: Point[];
  gates: GateMarker[];
  blockedZones: BlockedZone[];
  selectedOptionId: string;
  chosenLayout: FloorLayoutOption;
  referenceImage?: string | undefined;
  calibrationNote?: string | undefined;
}

export const FT_TO_M = 0.3048;

export const DEFAULT_PLANNER_DIMENSIONS: PlannerDimensions = {
  carWidth: VEHICLE_BAY_DIMENSIONS.fourWheeler.width, // 2.5 m
  carLength: VEHICLE_BAY_DIMENSIONS.fourWheeler.length, // 5.0 m
  bikeWidth: VEHICLE_BAY_DIMENSIONS.twoWheeler.width, // 1.2 m
  bikeLength: VEHICLE_BAY_DIMENSIONS.twoWheeler.length, // 2.5 m
  lane90: 6.0,
  lane60: 4.5,
  bikeLane: 2.0,
};

export const MIX_PRESET_PERCENT: Record<Exclude<MixPreset, "custom">, number> = {
  "more-cars": 20,
  equal: 40, // bikes take smaller footprints; 40% space keeps counts balanced & <= 60%
  "more-bikes": 60, // capped max
};

export const PLANNER_DISCLAIMER = "Estimate: get it checked on site before painting";

export function toMetres(value: number, unit: LengthUnit): number {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return unit === "ft" ? safe * FT_TO_M : safe;
}

export function fromMetres(metres: number, unit: LengthUnit): number {
  const safe = Number.isFinite(metres) ? Math.max(0, metres) : 0;
  return unit === "ft" ? safe / FT_TO_M : safe;
}

export function makeRectanglePolygon(widthM: number, lengthM: number): Point[] {
  const w = Math.max(0, widthM);
  const l = Math.max(0, lengthM);
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: l },
    { x: 0, y: l },
  ];
}

export function getPolygonBounds(poly: Point[]) {
  if (poly.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function getPolygonArea(poly: Point[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function getDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Converts tapped pixel corners from an uploaded photo/drawing into real-world metres.
 * Checks accuracy by comparing the predicted length of a second edge against the user's real measurement.
 */
export function calibratePolygonFromCorners(
  pixelCorners: Point[],
  edge1Index: number,
  edge1RealM: number,
  edge2Index?: number,
  edge2RealM?: number,
): {
  boundary: Point[];
  metresPerPixel: number;
  edge2PredictedM?: number | undefined;
  accuracyErrorPct?: number | undefined;
  accuracyStatus: "good" | "check" | "unchecked";
} {
  if (pixelCorners.length < 3 || edge1RealM <= 0) {
    return { boundary: [], metresPerPixel: 0, accuracyStatus: "unchecked" };
  }

  const a1 = pixelCorners[edge1Index % pixelCorners.length]!;
  const b1 = pixelCorners[(edge1Index + 1) % pixelCorners.length]!;
  const px1 = getDistance(a1, b1);
  if (px1 < 1e-3) {
    return { boundary: [], metresPerPixel: 0, accuracyStatus: "unchecked" };
  }

  const metresPerPixel = edge1RealM / px1;
  const rawBounds = getPolygonBounds(pixelCorners);
  const boundary: Point[] = pixelCorners.map((p) => ({
    x: Number(((p.x - rawBounds.minX) * metresPerPixel).toFixed(3)),
    y: Number(((p.y - rawBounds.minY) * metresPerPixel).toFixed(3)),
  }));

  if (
    typeof edge2Index === "number" &&
    typeof edge2RealM === "number" &&
    edge2RealM > 0 &&
    edge2Index >= 0
  ) {
    const a2 = pixelCorners[edge2Index % pixelCorners.length]!;
    const b2 = pixelCorners[(edge2Index + 1) % pixelCorners.length]!;
    const predicted = getDistance(a2, b2) * metresPerPixel;
    const errorPct = (Math.abs(predicted - edge2RealM) / edge2RealM) * 100;
    return {
      boundary,
      metresPerPixel,
      edge2PredictedM: Number(predicted.toFixed(2)),
      accuracyErrorPct: Number(errorPct.toFixed(1)),
      accuracyStatus: errorPct <= 8 ? "good" : "check",
    };
  }

  return { boundary, metresPerPixel, accuracyStatus: "unchecked" };
}

export function pointOnEdge(poly: Point[], edgeIndex: number, ratio: number): Point {
  if (poly.length < 2) return { x: 0, y: 0 };
  const idx = ((edgeIndex % poly.length) + poly.length) % poly.length;
  const a = poly[idx]!;
  const b = poly[(idx + 1) % poly.length]!;
  const t = Math.min(0.95, Math.max(0.05, ratio));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function buildDefaultGates(poly: Point[], entryCount: number, exitCount: number): GateMarker[] {
  const safeEntries = Math.max(1, Math.min(4, Math.floor(entryCount || 1)));
  const safeExits = Math.max(1, Math.min(4, Math.floor(exitCount || 1)));
  const total = safeEntries + safeExits;
  const gates: GateMarker[] = [];

  for (let i = 0; i < total; i++) {
    const isEntry = i < safeEntries;
    const edgeIndex = isEntry ? 0 : poly.length >= 3 ? Math.min(2, poly.length - 1) : 0;
    const groupCount = isEntry ? safeEntries : safeExits;
    const groupIdx = isEntry ? i : i - safeEntries;
    const ratio = groupCount === 1 ? 0.22 : 0.15 + (0.7 * groupIdx) / (groupCount - 1);
    const pt = pointOnEdge(poly, edgeIndex, ratio);
    gates.push({
      id: `${isEntry ? "entry" : "exit"}-${groupIdx + 1}`,
      kind: isEntry ? "entry" : "exit",
      edgeIndex,
      ratio,
      x: pt.x,
      y: pt.y,
      widthM: 4.0,
    });
  }
  return gates;
}

export function syncGatesToBoundary(gates: GateMarker[], poly: Point[]): GateMarker[] {
  if (poly.length < 3) return gates;
  return gates.map((g) => {
    const edgeIndex = g.edgeIndex % poly.length;
    const pt = pointOnEdge(poly, edgeIndex, g.ratio);
    return { ...g, edgeIndex, x: pt.x, y: pt.y };
  });
}

// ---------- Exact 2D Polygon & OBB Geometry ----------

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointOnSegment(p: Point, a: Point, b: Point, eps = 1e-4): boolean {
  if (Math.abs(cross(a, b, p)) > eps) return false;
  return (
    p.x >= Math.min(a.x, b.x) - eps &&
    p.x <= Math.max(a.x, b.x) + eps &&
    p.y >= Math.min(a.y, b.y) - eps &&
    p.y <= Math.max(a.y, b.y) + eps
  );
}

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  if (poly.length < 3) return false;
  // Treat boundary points as inside
  for (let i = 0; i < poly.length; i++) {
    if (pointOnSegment(p, poly[i]!, poly[(i + 1) % poly.length]!)) return true;
  }
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]!.x;
    const yi = poly[i]!.y;
    const xj = poly[j]!.x;
    const yj = poly[j]!.y;
    const intersects = yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function properSegmentsIntersect(a: Point, b: Point, c: Point, d: Point, eps = 1e-4): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  );
}

export function getSpotCorners(spot: Pick<PlannedSpot, "cx" | "cy" | "width" | "length" | "angleDeg">): Point[] {
  const rad = (spot.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = spot.width / 2;
  const hl = spot.length / 2;

  const local: Point[] = [
    { x: -hw, y: -hl },
    { x: hw, y: -hl },
    { x: hw, y: hl },
    { x: -hw, y: hl },
  ];

  return local.map((p) => ({
    x: spot.cx + p.x * cos - p.y * sin,
    y: spot.cy + p.x * sin + p.y * cos,
  }));
}

export function isSpotInsideBoundary(
  spot: Pick<PlannedSpot, "cx" | "cy" | "width" | "length" | "angleDeg">,
  boundary: Point[],
): boolean {
  if (boundary.length < 3) return false;
  const corners = getSpotCorners(spot);
  // Every corner must be inside boundary (with slight inset checked via midpoint too)
  for (const c of corners) {
    if (!pointInPolygon(c, boundary)) return false;
  }
  // Check edges do not cross outside concave polygons
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (!pointInPolygon(mid, boundary)) return false;
    for (let j = 0; j < boundary.length; j++) {
      if (properSegmentsIntersect(a, b, boundary[j]!, boundary[(j + 1) % boundary.length]!)) {
        return false;
      }
    }
  }
  return true;
}

function projectPolygon(corners: Point[], axis: Point) {
  let min = Infinity;
  let max = -Infinity;
  for (const c of corners) {
    const proj = c.x * axis.x + c.y * axis.y;
    if (proj < min) min = proj;
    if (proj > max) max = proj;
  }
  return { min, max };
}

/**
 * Exact Separating Axis Theorem check between two convex quads (spots / blocked zones).
 * Returns true if they strictly overlap beyond `eps` metres (shared painted lines are allowed).
 */
export function quadsOverlap(a: Point[], b: Point[], eps = 0.01): boolean {
  const polys = [a, b];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i]!;
      const p2 = poly[(i + 1) % poly.length]!;
      const edgeX = p2.x - p1.x;
      const edgeY = p2.y - p1.y;
      const len = Math.hypot(edgeX, edgeY);
      if (len < 1e-6) continue;
      const axis = { x: -edgeY / len, y: edgeX / len };
      const projA = projectPolygon(a, axis);
      const projB = projectPolygon(b, axis);
      if (projA.max <= projB.min + eps || projB.max <= projA.min + eps) {
        return false;
      }
    }
  }
  return true;
}

export function spotsOverlap(a: PlannedSpot, b: PlannedSpot, eps = 0.01): boolean {
  return quadsOverlap(getSpotCorners(a), getSpotCorners(b), eps);
}

export function spotOverlapsBlockedZone(
  spot: Pick<PlannedSpot, "cx" | "cy" | "width" | "length" | "angleDeg">,
  zone: BlockedZone,
): boolean {
  const zoneCorners: Point[] = [
    { x: zone.x, y: zone.y },
    { x: zone.x + zone.width, y: zone.y },
    { x: zone.x + zone.width, y: zone.y + zone.length },
    { x: zone.x, y: zone.y + zone.length },
  ];
  return quadsOverlap(getSpotCorners(spot), zoneCorners, 0.01);
}

function spotTooCloseToGate(
  spot: Pick<PlannedSpot, "cx" | "cy" | "width" | "length" | "angleDeg">,
  gates: GateMarker[],
): boolean {
  const corners = getSpotCorners(spot);
  for (const gate of gates) {
    const half = Math.max(1.8, gate.widthM / 2);
    const zone: BlockedZone = {
      id: gate.id,
      label: gate.kind,
      x: gate.x - half,
      y: gate.y - half,
      width: half * 2,
      length: half * 2,
    };
    const zoneCorners: Point[] = [
      { x: zone.x, y: zone.y },
      { x: zone.x + zone.width, y: zone.y },
      { x: zone.x + zone.width, y: zone.y + zone.length },
      { x: zone.x, y: zone.y + zone.length },
    ];
    if (quadsOverlap(corners, zoneCorners, 0.01)) {
      return true;
    }
  }
  return false;
}

export function validateLayoutSpots(
  spots: PlannedSpot[],
  boundary: Point[],
  blockedZones: BlockedZone[],
): { valid: boolean; outOfBoundsIds: string[]; overlappingIds: string[]; blockedIds: string[] } {
  const outOfBoundsIds: string[] = [];
  const overlappingSet = new Set<string>();
  const blockedIds: string[] = [];

  for (let i = 0; i < spots.length; i++) {
    const s = spots[i]!;
    if (!isSpotInsideBoundary(s, boundary)) {
      outOfBoundsIds.push(s.id);
    }
    if (blockedZones.some((z) => spotOverlapsBlockedZone(s, z))) {
      blockedIds.push(s.id);
    }
    for (let j = i + 1; j < spots.length; j++) {
      if (spotsOverlap(s, spots[j]!)) {
        overlappingSet.add(s.id);
        overlappingSet.add(spots[j]!.id);
      }
    }
  }

  const overlappingIds = Array.from(overlappingSet);
  return {
    valid: outOfBoundsIds.length === 0 && overlappingIds.length === 0 && blockedIds.length === 0,
    outOfBoundsIds,
    overlappingIds,
    blockedIds,
  };
}

// ---------- Rule-Based Layout Generator ----------

interface StripCandidate {
  category: VehicleCategory;
  depth: number; // perpendicular to lane
  pitch: number; // along lane (center-to-center)
  spotWidth: number;
  spotLength: number;
  angleDeg: number; // spot orientation relative to world +Y
  laneWidth: number;
  laneKind: PlannedLane["kind"];
  footprintPerSpot: number;
}

function makeStripCandidate(
  category: VehicleCategory,
  angle: 90 | 60,
  orientation: "horizontal" | "vertical",
  dims: PlannerDimensions,
): StripCandidate {
  const spotWidth = category === "two-wheeler" ? dims.bikeWidth : dims.carWidth;
  const spotLength = category === "two-wheeler" ? dims.bikeLength : dims.carLength;

  if (angle === 90) {
    return {
      category,
      depth: spotLength,
      pitch: spotWidth,
      spotWidth,
      spotLength,
      angleDeg: orientation === "horizontal" ? 0 : 90,
      laneWidth: category === "two-wheeler" ? dims.bikeLane : dims.lane90,
      laneKind: category === "two-wheeler" ? "bike" : "car90",
      footprintPerSpot: spotWidth * spotLength,
    };
  }

  // 60° angled bays (one-way traffic)
  const sin60 = Math.sin((60 * Math.PI) / 180); // 0.866
  const cos60 = Math.cos((60 * Math.PI) / 180); // 0.5
  const depth = spotLength * sin60 + spotWidth * cos60;
  const pitch = spotWidth / sin60;
  return {
    category,
    depth,
    pitch,
    spotWidth,
    spotLength,
    // Rotate +/-30 deg from perpendicular stall
    angleDeg: orientation === "horizontal" ? 30 : 120,
    laneWidth: category === "two-wheeler" ? dims.bikeLane : dims.lane60,
    laneKind: category === "two-wheeler" ? "bike" : "car60-oneway",
    footprintPerSpot: pitch * depth,
  };
}

function buildStrategyOption(
  input: FloorPlanInput,
  strategy: FloorLayoutOption["strategy"],
  title: string,
  subtitle: string,
  angle: 90 | 60,
  orientation: "horizontal" | "vertical",
): FloorLayoutOption {
  const { floor, boundary, gates, blockedZones, dimensions, tariffs } = input;
  const bounds = getPolygonBounds(boundary);
  const grossAreaSqm = getPolygonArea(boundary);
  const blockedAreaSqm = blockedZones.reduce((acc, z) => acc + Math.max(0, z.width * z.length), 0);
  const usableAreaSqm = Math.max(0, grossAreaSqm - blockedAreaSqm);

  // Reuse ParkKaro's official allocation helper (caps bikes at max 60%)
  const allocation = calculateVehicleAllocation(usableAreaSqm, input.requestedTwoWheelerPercent);

  const carSpec = makeStripCandidate("four-wheeler", angle, orientation, dimensions);
  const bikeSpec = makeStripCandidate("two-wheeler", angle, orientation, dimensions);

  // Axis along which spots line up (`u`), and axis stacking rows/lanes (`v`)
  const uMin = orientation === "horizontal" ? bounds.minX : bounds.minY;
  const uMax = orientation === "horizontal" ? bounds.maxX : bounds.maxY;
  const vMin = orientation === "horizontal" ? bounds.minY : bounds.minX;
  const vMax = orientation === "horizontal" ? bounds.maxY : bounds.maxX;

  const spanU = uMax - uMin;
  const spanV = vMax - vMin;

  // Perimeter turning/connector lane so every row connects to a gate with room to turn
  const connectorWidth = Math.min(
    Math.max(dimensions.bikeLane, Math.min(dimensions.lane60, angle === 60 ? dimensions.lane60 : dimensions.lane90)),
    Math.max(0, spanU * 0.25),
  );

  // Build rows across v using double-loaded modules: [rowA | lane | rowB]
  // Reserve target share of bike vs car rows based on allocation.twoWheelerPercent
  const spots: PlannedSpot[] = [];
  const lanes: PlannedLane[] = [];
  const warnings: string[] = [];

  if (spanU > connectorWidth + 1 && spanV > 2) {
    // Connector strip on the left/start side linking all lanes together & towards gate
    const connLane: PlannedLane =
      orientation === "horizontal"
        ? {
            id: `${floor}-${strategy}-conn`,
            x: uMin,
            y: vMin,
            width: Math.min(connectorWidth, spanU),
            length: spanV,
            orientation: "vertical",
            kind: "connector",
          }
        : {
            id: `${floor}-${strategy}-conn`,
            x: vMin,
            y: uMin,
            width: spanV,
            length: Math.min(connectorWidth, spanU),
            orientation: "horizontal",
            kind: "connector",
          };
    lanes.push(connLane);
  }

  let cursorV = vMin + 0.15;
  let rowIndex = 0;
  let bikeAreaUsed = 0;
  let carAreaUsed = 0;

  const targetBikeRatio = allocation.twoWheelerPercent / 100;

  const chooseNextCategory = (remainingV: number): VehicleCategory => {
    if (targetBikeRatio <= 0.01) return "four-wheeler";
    if (targetBikeRatio >= 0.99) return "two-wheeler";
    // If only a bike row + lane fits in remaining depth, use bikes
    if (remainingV < carSpec.depth + carSpec.laneWidth && remainingV >= bikeSpec.depth + bikeSpec.laneWidth) {
      return "two-wheeler";
    }
    const totalUsed = bikeAreaUsed + carAreaUsed;
    const currentBikeRatio = totalUsed > 0 ? bikeAreaUsed / totalUsed : 0;
    // Keep bikes strictly <= requested share when reasonable, or place bikes first when deficit exists
    return currentBikeRatio < targetBikeRatio ? "two-wheeler" : "four-wheeler";
  };

  const placeRowAlongU = (
    spec: StripCandidate,
    vStart: number,
    rowIdx: number,
    isBikeZone: boolean,
  ): number => {
    const centerV = vStart + spec.depth / 2;
    const uStart = uMin + connectorWidth + 0.2;
    const uEnd = uMax - 0.2;
    const halfAlong =
      angle === 60
        ? (Math.abs(spec.spotWidth * Math.cos((30 * Math.PI) / 180)) +
            Math.abs(spec.spotLength * Math.sin((30 * Math.PI) / 180))) /
          2
        : spec.pitch / 2;

    let placed = 0;
    for (let u = uStart + halfAlong; u + halfAlong <= uEnd + 0.01; u += spec.pitch) {
      const cx = orientation === "horizontal" ? u : centerV;
      const cy = orientation === "horizontal" ? centerV : u;
      const candidate: PlannedSpot = {
        id: `${floor}-${strategy}-${spec.category === "two-wheeler" ? "B" : "C"}-${spots.length + 1}`,
        floor,
        code: `${spec.category === "two-wheeler" ? "2W" : "C"}-${String(
          spots.filter((s) => s.category === spec.category).length + 1,
        ).padStart(2, "0")}`,
        category: spec.category,
        cx,
        cy,
        width: spec.spotWidth,
        length: spec.spotLength,
        angleDeg: spec.angleDeg,
        rowIndex: rowIdx,
        zone: isBikeZone ? "Bike zone" : rowIdx % 2 === 0 ? "Car zone A" : "Car zone B",
        connectedToGate: true,
      };

      if (!isSpotInsideBoundary(candidate, boundary)) continue;
      if (blockedZones.some((z) => spotOverlapsBlockedZone(candidate, z))) continue;
      if (spotTooCloseToGate(candidate, gates)) continue;
      if (spots.some((existing) => spotsOverlap(candidate, existing))) continue;

      spots.push(candidate);
      placed++;
    }
    return placed;
  };

  while (cursorV < vMax - 0.5 && rowIndex < 40) {
    const remaining = vMax - cursorV;
    const cat = chooseNextCategory(remaining);
    const spec = cat === "two-wheeler" ? bikeSpec : carSpec;

    // Need at least 1 row + 1 driving lane to connect spots with turning room
    if (remaining < spec.depth + spec.laneWidth) {
      // Fallback: try bike row + bike lane if car module didn't fit
      if (cat === "four-wheeler" && targetBikeRatio > 0 && remaining >= bikeSpec.depth + bikeSpec.laneWidth) {
        const bCount = placeRowAlongU(bikeSpec, cursorV, rowIndex, true);
        if (bCount > 0) {
          bikeAreaUsed += bCount * allocation.twoWheelerBayArea;
        }
        const laneY = cursorV + bikeSpec.depth;
        lanes.push(
          orientation === "horizontal"
            ? {
                id: `${floor}-${strategy}-lane-${rowIndex}`,
                x: uMin,
                y: laneY,
                width: Math.max(0, spanU - 0.1),
                length: bikeSpec.laneWidth,
                orientation: "horizontal",
                kind: "bike",
                direction: rowIndex % 2 === 0 ? "forward" : "reverse",
              }
            : {
                id: `${floor}-${strategy}-lane-${rowIndex}`,
                x: laneY,
                y: uMin,
                width: bikeSpec.laneWidth,
                length: Math.max(0, spanU - 0.1),
                orientation: "vertical",
                kind: "bike",
                direction: rowIndex % 2 === 0 ? "forward" : "reverse",
              },
        );
        cursorV = laneY + bikeSpec.laneWidth;
        rowIndex++;
      }
      break;
    }

    // Row 1 (faces driving lane)
    const placed1 = placeRowAlongU(spec, cursorV, rowIndex, cat === "two-wheeler");
    if (cat === "two-wheeler") {
      bikeAreaUsed += placed1 * allocation.twoWheelerBayArea;
    } else {
      carAreaUsed += placed1 * allocation.fourWheelerBayArea;
    }
    rowIndex++;

    // Driving lane
    const laneStartV = cursorV + spec.depth;
    lanes.push(
      orientation === "horizontal"
        ? {
            id: `${floor}-${strategy}-lane-${rowIndex}`,
            x: uMin,
            y: laneStartV,
            width: Math.max(0, spanU - 0.1),
            length: spec.laneWidth,
            orientation: "horizontal",
            kind: spec.laneKind,
            direction: rowIndex % 2 === 0 ? "forward" : "reverse",
          }
        : {
            id: `${floor}-${strategy}-lane-${rowIndex}`,
            x: laneStartV,
            y: uMin,
            width: spec.laneWidth,
            length: Math.max(0, spanU - 0.1),
            orientation: "vertical",
            kind: spec.laneKind,
            direction: rowIndex % 2 === 0 ? "forward" : "reverse",
          },
    );

    cursorV = laneStartV + spec.laneWidth;

    // Row 2 (double-loaded across the same lane)
    if (vMax - cursorV >= spec.depth) {
      const placed2 = placeRowAlongU(spec, cursorV, rowIndex, cat === "two-wheeler");
      if (cat === "two-wheeler") {
        bikeAreaUsed += placed2 * allocation.twoWheelerBayArea;
      } else {
        carAreaUsed += placed2 * allocation.fourWheelerBayArea;
      }
      cursorV += spec.depth + 0.15;
      rowIndex++;
    }
  }

  // Re-number cleanly so spot codes read nicely on the plan
  let bikeIdx = 0;
  let carIdx = 0;
  const numberedSpots = spots.map((s) => {
    if (s.category === "two-wheeler") {
      bikeIdx++;
      return { ...s, code: `B-${String(bikeIdx).padStart(2, "0")}` };
    }
    carIdx++;
    return { ...s, code: `C-${String(carIdx).padStart(2, "0")}` };
  });

  if (gates.length === 0) {
    warnings.push("Add at least one gate so cars and bikes can enter.");
  }
  if (numberedSpots.length === 0) {
    warnings.push("This area is too small for a driving lane plus parking spots.");
  }
  if (angle === 60) {
    warnings.push("One-way lane arrows shown — keep entry and exit separate.");
  }

  const bikeCount = bikeIdx;
  const carCount = carIdx;
  const bikeEarningsBase = bikeCount * tariffs["two-wheeler"].baseAmount;
  const carEarningsBase = carCount * tariffs["four-wheeler"].baseAmount;
  const totalEarningsBase = bikeEarningsBase + carEarningsBase;
  const totalEarningsDailyMax =
    bikeCount * tariffs["two-wheeler"].dailyMaximum +
    carCount * tariffs["four-wheeler"].dailyMaximum;

  const actualFootprintTotal =
    bikeCount * allocation.twoWheelerBayArea + carCount * allocation.fourWheelerBayArea;
  const twoWheelerPercentActual =
    actualFootprintTotal > 0
      ? Math.round(((bikeCount * allocation.twoWheelerBayArea) / actualFootprintTotal) * 100)
      : 0;

  return {
    id: `${floor}-${strategy}`,
    strategy,
    title,
    subtitle,
    angleDeg: angle,
    orientation,
    oneWay: angle === 60,
    spots: numberedSpots,
    lanes,
    bikeCount,
    carCount,
    bikeEarningsBase,
    carEarningsBase,
    totalEarningsBase,
    totalEarningsDailyMax,
    grossAreaSqm: Number(grossAreaSqm.toFixed(1)),
    usableAreaSqm: Number(usableAreaSqm.toFixed(1)),
    blockedAreaSqm: Number(blockedAreaSqm.toFixed(1)),
    twoWheelerPercentActual,
    allConnected: gates.length > 0 && numberedSpots.every((s) => s.connectedToGate),
    allocation,
    warnings,
  };
}

/**
 * Generates rule-based layout options across 90° and 60° rows in both directions
 * and returns the top 3 distinct options ranked by usable capacity & mix match.
 */
export function generateTopLayouts(input: FloorPlanInput): FloorLayoutOption[] {
  const candidates: FloorLayoutOption[] = [
    buildStrategyOption(
      input,
      "90-h",
      "90° straight rows (across)",
      `Easy two-way lanes (${input.dimensions.lane90} m for cars)`,
      90,
      "horizontal",
    ),
    buildStrategyOption(
      input,
      "90-v",
      "90° straight rows (up-down)",
      `Two-way vertical lanes (${input.dimensions.lane90} m for cars)`,
      90,
      "vertical",
    ),
    buildStrategyOption(
      input,
      "60-h",
      "60° angled rows (one-way across)",
      `Easier turn-in with ${input.dimensions.lane60} m one-way lane`,
      60,
      "horizontal",
    ),
    buildStrategyOption(
      input,
      "60-v",
      "60° angled rows (one-way up-down)",
      `Easier turn-in with ${input.dimensions.lane60} m vertical lane`,
      60,
      "vertical",
    ),
  ];

  const targetPct = Math.min(60, Math.max(0, input.requestedTwoWheelerPercent));

  const ranked = [...candidates].sort((a, b) => {
    const scoreOf = (opt: FloorLayoutOption) => {
      // Weight cars higher by footprint/earnings while rewarding mix closeness
      const mixDiff = Math.abs(opt.twoWheelerPercentActual - targetPct);
      const capacityScore = opt.carCount * 4 + opt.bikeCount * 1.4;
      const mixBonus = Math.max(0, 15 - mixDiff * 0.25);
      return capacityScore + mixBonus;
    };
    return scoreOf(b) - scoreOf(a);
  });

  return ranked.slice(0, 3);
}

/**
 * Converts saved owner floor plans into driver-facing DemoSlot[] so once Admin approves
 * a submitted property, drivers immediately see and book spots from the chosen layout.
 */
export function convertPlanToDemoSlots(
  lotPrefix: string,
  floorPlans: SavedFloorPlan[],
): DemoSlot[] {
  return floorPlans.flatMap((fp, fIdx) =>
    fp.chosenLayout.spots.map((spot, idx) => ({
      id: `${lotPrefix}-${fp.floor}-${spot.code}`,
      bayNumber: `${fp.floor}-${spot.code}`,
      floor: fp.floor,
      zone: spot.zone,
      category: spot.category,
      status: "available" as const,
      sensorId: `SNS-${lotPrefix.toUpperCase().slice(0, 4)}-${fIdx + 1}${String(idx + 1).padStart(2, "0")}`,
    })),
  );
}

export function recalcLayoutTotals(
  option: FloorLayoutOption,
  tariffs: Record<VehicleCategory, Tariff>,
): FloorLayoutOption {
  const bikeCount = option.spots.filter((s) => s.category === "two-wheeler").length;
  const carCount = option.spots.filter((s) => s.category === "four-wheeler").length;
  const bikeEarningsBase = bikeCount * tariffs["two-wheeler"].baseAmount;
  const carEarningsBase = carCount * tariffs["four-wheeler"].baseAmount;
  const bikeBayArea = option.allocation.twoWheelerBayArea;
  const carBayArea = option.allocation.fourWheelerBayArea;
  const totalBayArea = bikeCount * bikeBayArea + carCount * carBayArea;
  const twoWheelerPercentActual =
    totalBayArea > 0 ? Math.round(((bikeCount * bikeBayArea) / totalBayArea) * 100) : 0;

  return {
    ...option,
    bikeCount,
    carCount,
    bikeEarningsBase,
    carEarningsBase,
    totalEarningsBase: bikeEarningsBase + carEarningsBase,
    totalEarningsDailyMax:
      bikeCount * tariffs["two-wheeler"].dailyMaximum +
      carCount * tariffs["four-wheeler"].dailyMaximum,
    twoWheelerPercentActual,
  };
}
