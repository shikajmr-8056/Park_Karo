import type { MapCenterLocation } from "@/components/parkkaro/parkkaro-map";
import {
  DEMO_LOTS,
  type DemoLot,
  INITIAL_SEEKER_BOOKINGS,
  type SeekerBookingRecord,
} from "@/lib/parkkaro-data";
import { loadMergedLots } from "@/lib/owner-store";
import type { VehicleCategory } from "@/lib/parking-domain";

const KEYS = {
  lots: "pk_seeker_lots",
  bookings: "pk_seeker_bookings",
  search: "pk_seeker_search",
  activeVehicle: "pk_seeker_vehicle",
  vehiclesList: "pk_seeker_vehicles",
  activeStartedAt: "pk_seeker_active_started_at",
  profile: "pk_seeker_profile",
} as const;

export interface SeekerProfile {
  name: string;
  phone: string;
  email: string;
}

export interface SeekerSearchContext {
  query: string;
  centerLocation: MapCenterLocation | null;
  searchRadiusM: number;
  realModeActive: boolean;
}

export interface StoredVehicle {
  category: VehicleCategory;
  plate: string;
  model: string;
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

export function loadSeekerLots(): DemoLot[] {
  const approvedCustom = loadMergedLots({ onlyApprovedCustom: true }).filter(
    (l) => !DEMO_LOTS.some((d) => d.id === l.id),
  );
  const saved = safeRead<DemoLot[]>(KEYS.lots);
  if (Array.isArray(saved) && saved.length > 0) {
    // Strip any previously cached Bengaluru sample lots
    const realSaved = saved.filter((l) => !DEMO_LOTS.some((d) => d.id === l.id));
    const savedIds = new Set(realSaved.map((l) => l.id));
    const newlyApproved = approvedCustom.filter((l) => !savedIds.has(l.id));
    return [...newlyApproved, ...realSaved];
  }
  return approvedCustom;
}

export function saveSeekerLots(lots: DemoLot[]) {
  safeWrite(KEYS.lots, lots);
}

export function findSeekerLotById(lotId: string): DemoLot | null {
  const fromSaved = loadSeekerLots().find((l) => l.id === lotId);
  if (fromSaved) return fromSaved;
  return loadMergedLots({ onlyApprovedCustom: true }).find((l) => l.id === lotId) ?? DEMO_LOTS.find((l) => l.id === lotId) ?? null;
}

export function loadSeekerBookings(): SeekerBookingRecord[] {
  const saved = safeRead<SeekerBookingRecord[]>(KEYS.bookings);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  return INITIAL_SEEKER_BOOKINGS;
}

export function saveSeekerBookings(bookings: SeekerBookingRecord[]) {
  safeWrite(KEYS.bookings, bookings);
}

export function loadSeekerSearch(): SeekerSearchContext | null {
  return safeRead<SeekerSearchContext>(KEYS.search);
}

export function saveSeekerSearch(context: SeekerSearchContext) {
  safeWrite(KEYS.search, context);
}

export function loadSavedVehicles(): StoredVehicle[] {
  const list = safeRead<StoredVehicle[]>(KEYS.vehiclesList);
  if (Array.isArray(list) && list.length > 0) return list;
  return [];
}

export function loadActiveVehicle(): StoredVehicle {
  const list = loadSavedVehicles();
  const single = safeRead<Partial<StoredVehicle>>(KEYS.activeVehicle);
  const fallback = list[0];
  return {
    category: single?.category ?? fallback?.category ?? "four-wheeler",
    plate: single?.plate ?? fallback?.plate ?? "KA 03 MQ 4821",
    model: single?.model ?? fallback?.model ?? "",
  };
}

export function saveActiveVehicle(vehicle: StoredVehicle) {
  safeWrite(KEYS.activeVehicle, vehicle);
}

export function saveSavedVehicles(vehicles: StoredVehicle[]) {
  safeWrite(KEYS.vehiclesList, vehicles.slice(0, 2));
}

export function loadSeekerProfile(): SeekerProfile {
  const saved = safeRead<Partial<SeekerProfile>>(KEYS.profile);
  return {
    name: saved?.name ?? "Driver",
    phone: saved?.phone ?? "+91 98765 43210",
    email: saved?.email ?? "",
  };
}

export function saveSeekerProfile(profile: SeekerProfile) {
  safeWrite(KEYS.profile, profile);
}

export function markActiveBookingStartedNow() {
  safeWrite(KEYS.activeStartedAt, Date.now());
}

export function loadActiveElapsedSeconds(defaultSeconds = 4938): number {
  const startedAt = safeRead<number>(KEYS.activeStartedAt);
  if (typeof startedAt === "number" && startedAt > 0) {
    return Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  }
  return defaultSeconds;
}
