import { DEMO_LOTS, type DemoLot } from "./parkkaro-data";
import type { PlaceType, SavedFloorPlan, PlannerDimensions } from "./parking-planner";
import type { Tariff, VehicleCategory } from "./parking-domain";

const KEYS = {
  ownerLots: "pk_owner_lots_v1",
  ownerPlans: "pk_owner_plans_v1",
  ownerProfile: "pk_owner_profile",
} as const;

export interface SavedOwnerPlanRecord {
  lotId: string;
  placeName: string;
  placeType: PlaceType;
  landmark: string;
  address: string;
  lat: number;
  lng: number;
  floorCount: number;
  entryGates: number;
  exitGates: number;
  twoWheelerPercent: number;
  dimensions: PlannerDimensions;
  tariffs: Record<VehicleCategory, Tariff>;
  floorPlans: SavedFloorPlan[];
  submittedAt: string;
  status: "Waiting for approval" | "Verified" | "Docs requested";
}

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function safeRead<T>(key: string): T | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown) {
  if (!canUseStorage()) return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadOwnerPlanRecords(): SavedOwnerPlanRecord[] {
  const saved = safeRead<SavedOwnerPlanRecord[]>(KEYS.ownerPlans);
  return Array.isArray(saved) ? saved : [];
}

export function saveOwnerPlanRecord(record: SavedOwnerPlanRecord) {
  const existing = loadOwnerPlanRecords().filter((r) => r.lotId !== record.lotId);
  safeWrite(KEYS.ownerPlans, [record, ...existing]);
}

export function loadCustomOwnerLots(): DemoLot[] {
  const saved = safeRead<DemoLot[]>(KEYS.ownerLots);
  return Array.isArray(saved) ? saved : [];
}

export function saveCustomOwnerLot(lot: DemoLot) {
  const existing = loadCustomOwnerLots().filter((l) => l.id !== lot.id);
  safeWrite(KEYS.ownerLots, [lot, ...existing]);
}

export function updateCustomLotVerification(
  lotId: string,
  status: DemoLot["verificationStatus"],
) {
  const lots = loadCustomOwnerLots().map((l) =>
    l.id === lotId ? { ...l, verificationStatus: status } : l,
  );
  safeWrite(KEYS.ownerLots, lots);

  const plans = loadOwnerPlanRecords().map((r) =>
    r.lotId === lotId
      ? {
          ...r,
          status:
            status === "Verified"
              ? ("Verified" as const)
              : status === "Docs requested"
                ? ("Docs requested" as const)
                : ("Waiting for approval" as const),
        }
      : r,
  );
  safeWrite(KEYS.ownerPlans, plans);
}

/**
 * Returns owner-submitted custom lots merged ahead of base lots.
 * Optionally filters to approved (Verified) custom lots for drivers on /seeker.
 */
export function loadMergedLots(options?: { onlyApprovedCustom?: boolean }): DemoLot[] {
  const custom = loadCustomOwnerLots();
  const visibleCustom = options?.onlyApprovedCustom
    ? custom.filter((l) => l.verificationStatus === "Verified")
    : custom;
  const customIds = new Set(visibleCustom.map((l) => l.id));
  return [...visibleCustom, ...DEMO_LOTS.filter((l) => !customIds.has(l.id))];
}

export function loadOwnerProfile(): { name: string; phone: string } | null {
  return safeRead<{ name: string; phone: string }>(KEYS.ownerProfile);
}

export function saveOwnerProfile(profile: { name: string; phone: string }) {
  safeWrite(KEYS.ownerProfile, profile);
}
