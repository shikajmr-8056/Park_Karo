export type BayStatus = "available" | "occupied" | "reserved" | "held" | "offline";
export type VehicleCategory = "two-wheeler" | "four-wheeler";

export interface ParkingBay {
  id: string;
  floor: "B1" | "B2" | "B3";
  row: number;
  column: number;
  category: VehicleCategory;
  status: BayStatus;
  sensor: string;
  vehicle?: string;
  customer?: string;
}

export interface Tariff {
  baseHours: number;
  baseAmount: number;
  additionalHourAmount: number;
  dailyMaximum: number;
}

export const VEHICLE_BAY_DIMENSIONS = {
  twoWheeler: { width: 1.2, length: 2.5 },
  fourWheeler: { width: 2.5, length: 5 },
} as const;

export const DEFAULT_TARIFFS: Record<VehicleCategory, Tariff> = {
  "two-wheeler": {
    baseHours: 3,
    baseAmount: 35,
    additionalHourAmount: 12,
    dailyMaximum: 140,
  },
  "four-wheeler": {
    baseHours: 3,
    baseAmount: 90,
    additionalHourAmount: 25,
    dailyMaximum: 360,
  },
};

export function calculateVehicleAllocation(usableArea: number, requestedTwoWheelerPercent: number) {
  const safeArea = Math.max(0, Number.isFinite(usableArea) ? usableArea : 0);
  const twoWheelerPercent = Math.min(60, Math.max(0, requestedTwoWheelerPercent));
  const twoWheelerArea = safeArea * (twoWheelerPercent / 100);
  const fourWheelerArea = safeArea - twoWheelerArea;
  const twoWheelerBayArea = VEHICLE_BAY_DIMENSIONS.twoWheeler.width * VEHICLE_BAY_DIMENSIONS.twoWheeler.length;
  const fourWheelerBayArea = VEHICLE_BAY_DIMENSIONS.fourWheeler.width * VEHICLE_BAY_DIMENSIONS.fourWheeler.length;

  return {
    usableArea: safeArea,
    twoWheelerPercent,
    twoWheelerArea,
    fourWheelerArea,
    twoWheelerCapacity: Math.floor(twoWheelerArea / twoWheelerBayArea),
    fourWheelerCapacity: Math.floor(fourWheelerArea / fourWheelerBayArea),
    twoWheelerBayArea,
    fourWheelerBayArea,
  };
}

export function calculateParkingCharge(durationHours: number, tariff: Tariff) {
  const billableHours = Math.max(1, Math.ceil(Number.isFinite(durationHours) ? durationHours : 1));
  const additionalHours = Math.max(0, billableHours - tariff.baseHours);
  const uncappedCharge = tariff.baseAmount + additionalHours * tariff.additionalHourAmount;
  return Math.min(uncappedCharge, tariff.dailyMaximum);
}

export function extendParkingSession(durationHours: number, tariff: Tariff) {
  const currentHours = Math.max(1, Math.ceil(Number.isFinite(durationHours) ? durationHours : 1));
  const nextDurationHours = Math.min(24, currentHours + 1);

  return {
    durationHours: nextDurationHours,
    amount: calculateParkingCharge(nextDurationHours, tariff),
  };
}

export function createDemoBays(): ParkingBay[] {
  const floors = ["B1", "B2", "B3"] as const;
  const statuses: BayStatus[] = [
    "available",
    "occupied",
    "available",
    "reserved",
    "occupied",
    "available",
    "held",
    "occupied",
    "available",
    "offline",
    "available",
    "occupied",
  ];

  return floors.flatMap((floor, floorIndex) =>
    Array.from({ length: 24 }, (_, index) => {
      const status = statuses[(index * 5 + floorIndex * 3) % statuses.length] ?? "available";
      const category: VehicleCategory = index % 4 === 0 ? "two-wheeler" : "four-wheeler";
      const bay: ParkingBay = {
        id: `${floor}-${String(index + 1).padStart(3, "0")}`,
        floor,
        row: Math.floor(index / 8),
        column: index % 8,
        category,
        status,
        sensor: `SG-${floorIndex + 1}${String(index + 1).padStart(3, "0")}`,
        ...(status === "occupied" ? { vehicle: `KA 03 MN ${7100 + index + floorIndex * 24}` } : {}),
        ...(status === "occupied" || status === "reserved"
          ? { customer: ["Aarav Mehta", "Priya Nair", "Rohan Shah", "Maya Iyer"][index % 4] ?? "Guest driver" }
          : {}),
      };

      return bay;
    }),
  );
}

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}