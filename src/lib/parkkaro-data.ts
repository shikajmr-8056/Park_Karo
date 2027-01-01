import {
  DEFAULT_TARIFFS,
  formatCurrency,
  type Tariff,
  type VehicleCategory,
} from "./parking-domain";

export type SlotVisualStatus = "available" | "occupied" | "reserved" | "blocked";
export type FloorCode = "B1" | "B2" | "B3";

export interface DemoSlot {
  id: string;
  bayNumber: string;
  floor: FloorCode;
  zone: string;
  category: VehicleCategory;
  status: SlotVisualStatus;
  sensorId: string;
  nearLift?: boolean;
  evReady?: boolean;
}

export interface DemoLot {
  id: string;
  name: string;
  area: string;
  city: string;
  address: string;
  distanceKm: number;
  distanceM?: number | undefined;
  source?: "osm" | "osm-potential" | "demo" | undefined;
  osmParkingType?: string | undefined;
  osmCapacity?: number | undefined;
  osmFee?: string | undefined;
  driveMins: number;
  walkMins: number;
  hours: string;
  is24x7: boolean;
  photos: string[];
  amenities: string[];
  directions: string[];
  gracePeriodMins: number;
  noShowRule: string;
  overstayRule: string;
  mapX: number; // %
  mapY: number; // %
  lat: number;
  lng: number;
  tariffs: Record<VehicleCategory, Tariff>;
  twoWheelerPercent: number;
  floors: FloorCode[];
  gateName: string;
  verificationStatus: "Verified" | "Pending review" | "Docs requested";
  ownerName: string;
  slots: DemoSlot[];
  isFullDemo?: boolean;
}

export interface SeekerBookingRecord {
  id: string;
  lotId: string;
  lotName: string;
  address: string;
  bayNumber: string;
  floor: FloorCode;
  zone: string;
  category: VehicleCategory;
  plate: string;
  arrivalTime: string;
  durationHours: number;
  baseAmount: number;
  totalAmount: number;
  status: "active" | "upcoming" | "completed";
  directions: string;
  graceMins: number;
  createdAt: string;
  offlineSaved: boolean;
}

export interface OwnerDevice {
  id: string;
  label: string;
  type: "Boom Barrier" | "ANPR Camera" | "Bay Sensor" | "QR Scanner";
  location: string;
  status: "Online" | "Warning" | "Offline";
  lastPing: string;
  battery?: string;
}

export interface AdminUserRecord {
  id: string;
  name: string;
  phone: string;
  role: "Seeker" | "Owner";
  city: string;
  status: "Active" | "Suspended";
  vehicleOrLots: string;
}

export interface AdminDispute {
  id: string;
  bookingId: string;
  lotName: string;
  issue: string;
  amount: number;
  reportedBy: "Seeker" | "Owner";
  status: "Open" | "Investigating" | "Resolved";
  createdAt: string;
}

function buildLotSlots(lotPrefix: string, floors: FloorCode[], fullMode = false): DemoSlot[] {
  const pattern: SlotVisualStatus[] = fullMode
    ? ["occupied", "occupied", "reserved", "occupied", "blocked", "occupied"]
    : [
        "available",
        "occupied",
        "available",
        "reserved",
        "available",
        "occupied",
        "blocked",
        "available",
        "available",
        "reserved",
        "occupied",
        "available",
      ];

  return floors.flatMap((floor, fIdx) =>
    Array.from({ length: 16 }, (_, idx) => {
      const isTwoWheeler = idx < 6;
      const zone = isTwoWheeler ? "Bike zone" : idx < 11 ? "Car zone A" : "Car zone B";
      const status = pattern[(idx + fIdx * 3) % pattern.length] ?? "available";
      const code = isTwoWheeler ? `2W-${idx + 1}` : `C-${String(idx - 5).padStart(2, "0")}`;
      return {
        id: `${lotPrefix}-${floor}-${code}`,
        bayNumber: `${floor}-${code}`,
        floor,
        zone,
        category: isTwoWheeler ? "two-wheeler" : "four-wheeler",
        status,
        sensorId: `SNS-${lotPrefix.toUpperCase()}-${fIdx + 1}${String(idx + 1).padStart(2, "0")}`,
        nearLift: idx === 6 || idx === 7,
        evReady: idx === 11 || idx === 12,
      };
    }),
  );
}

export const DEMO_LOTS: DemoLot[] = [
  {
    id: "indiranagar-metro",
    name: "100 Feet Road Plaza",
    area: "Indiranagar",
    city: "Bengaluru",
    address: "100 Feet Rd, near Metro Gate 2, Indiranagar",
    distanceKm: 0.6,
    driveMins: 3,
    walkMins: 6,
    hours: "Open 24×7",
    is24x7: true,
    photos: ["/images/parking-covered.jpg", "/images/parking-mixed.jpg", "/images/parking-rooftop.jpg"],
    amenities: ["Covered spots", "24×7 CCTV", "Bike parking", "EV ready", "Lift access"],
    directions: [
      "Turn left 40m after Indiranagar Metro Gate 2.",
      "Scan your QR pass at the entry gate.",
      "Follow the green signs to your parking spot.",
    ],
    gracePeriodMins: 15,
    noShowRule: "We hold your spot for 15 mins after your start time. If you don't come, it frees up with a ₹20 fee.",
    overstayRule: "First 10 mins extra are free. After that, each extra hour is charged.",
    mapX: 48,
    mapY: 42,
    lat: 12.9784,
    lng: 77.6408,
    tariffs: {
      "two-wheeler": { ...DEFAULT_TARIFFS["two-wheeler"], baseAmount: 30, additionalHourAmount: 10, dailyMaximum: 120 },
      "four-wheeler": { ...DEFAULT_TARIFFS["four-wheeler"] },
    },
    twoWheelerPercent: 45,
    floors: ["B1", "B2", "B3"],
    gateName: "Gate A · 100 Ft Rd",
    verificationStatus: "Verified",
    ownerName: "Kavita Deshmukh",
    slots: buildLotSlots("ind", ["B1", "B2", "B3"]),
  },
  {
    id: "koramangala-block4",
    name: "80 Feet Corner Deck",
    area: "Koramangala 4th Block",
    city: "Bengaluru",
    address: "80 Feet Main Rd, opp. BDA Complex",
    distanceKm: 1.4,
    driveMins: 6,
    walkMins: 14,
    hours: "6:00 AM – 11:30 PM",
    is24x7: false,
    photos: ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
    amenities: ["Separate bike ramp", "Security guard", "Shaded roof", "UPI receipt"],
    directions: [
      "Enter from the lane beside the signal.",
      "Bikes take the left ramp; cars go straight.",
      "Show your saved QR pass at the gate if signal is weak.",
    ],
    gracePeriodMins: 15,
    noShowRule: "We hold your spot for 15 mins after your start time. After that, it opens for others.",
    overstayRule: "Each extra hour adds to your bill, up to the most you pay in a day.",
    mapX: 70,
    mapY: 28,
    lat: 12.9352,
    lng: 77.6245,
    tariffs: {
      "two-wheeler": { baseHours: 3, baseAmount: 35, additionalHourAmount: 12, dailyMaximum: 140 },
      "four-wheeler": { baseHours: 3, baseAmount: 80, additionalHourAmount: 25, dailyMaximum: 320 },
    },
    twoWheelerPercent: 55,
    floors: ["B1", "B2"],
    gateName: "Main Entry · Service Lane",
    verificationStatus: "Verified",
    ownerName: "Siddharth Rao",
    slots: buildLotSlots("kor", ["B1", "B2"]),
  },
  {
    id: "mg-road-terrace",
    name: "Church Street Terrace",
    area: "MG Road",
    city: "Bengaluru",
    address: "Off Church Street, Shanthala Nagar",
    distanceKm: 2.3,
    driveMins: 9,
    walkMins: 22,
    hours: "7:00 AM – 11:00 PM",
    is24x7: false,
    photos: ["/images/parking-rooftop.jpg", "/images/parking-covered.jpg"],
    amenities: ["Open terrace", "Solar shade", "CCTV", "Restroom"],
    directions: [
      "Approach via Rest House Road to avoid pedestrian zone.",
      "Scan QR at Ground Gate 2 before taking the car lift.",
    ],
    gracePeriodMins: 10,
    noShowRule: "We hold your spot for 10 mins on busy weekends.",
    overstayRule: "Each extra hour adds to your bill, up to the most you pay in a day.",
    mapX: 28,
    mapY: 64,
    lat: 12.9756,
    lng: 77.6066,
    tariffs: {
      "two-wheeler": { baseHours: 2, baseAmount: 25, additionalHourAmount: 10, dailyMaximum: 110 },
      "four-wheeler": { baseHours: 2, baseAmount: 75, additionalHourAmount: 30, dailyMaximum: 350 },
    },
    twoWheelerPercent: 35,
    floors: ["B1", "B2"],
    gateName: "Gate 2 · Rest House Rd",
    verificationStatus: "Pending review",
    ownerName: "Rohan Kulkarni",
    slots: buildLotSlots("mgr", ["B1", "B2"]),
  },
  {
    id: "hsr-full-lot",
    name: "27th Main Compact Lot",
    area: "HSR Sector 1",
    city: "Bengaluru",
    address: "27th Main Rd, near Agara Junction",
    distanceKm: 3.1,
    driveMins: 11,
    walkMins: 28,
    hours: "Open 24×7",
    is24x7: true,
    photos: ["/images/parking-covered.jpg"],
    amenities: ["CCTV", "24×7 gate", "Covered spots"],
    directions: ["Enter from 27th Main crossroad beside the pharmacy."],
    gracePeriodMins: 15,
    noShowRule: "We hold your spot for 15 mins before freeing it up.",
    overstayRule: "Each extra hour is charged after the free 15 mins.",
    mapX: 62,
    mapY: 72,
    lat: 12.9121,
    lng: 77.6446,
    tariffs: {
      "two-wheeler": { ...DEFAULT_TARIFFS["two-wheeler"] },
      "four-wheeler": { ...DEFAULT_TARIFFS["four-wheeler"] },
    },
    twoWheelerPercent: 60,
    floors: ["B1"],
    gateName: "East Gate · 27th Main",
    verificationStatus: "Docs requested",
    ownerName: "Meena Joshi",
    slots: buildLotSlots("hsr", ["B1"], true),
    isFullDemo: true,
  },
];

export const INITIAL_SEEKER_BOOKINGS: SeekerBookingRecord[] = [
  {
    id: "PK-4082",
    lotId: "indiranagar-metro",
    lotName: "100 Feet Road Plaza",
    address: "100 Feet Rd, near Metro Gate 2, Indiranagar",
    bayNumber: "B1-C-04",
    floor: "B1",
    zone: "Car zone A",
    category: "four-wheeler",
    plate: "KA 03 MQ 4821",
    arrivalTime: "Today, 1:15 PM",
    durationHours: 3,
    baseAmount: 90,
    totalAmount: 90,
    status: "active",
    directions: "Enter Gate A · Keep right for Car zone A · Spot 04 is beside the lift",
    graceMins: 15,
    createdAt: "Active booking",
    offlineSaved: true,
  },
  {
    id: "PK-3920",
    lotId: "koramangala-block4",
    lotName: "80 Feet Corner Deck",
    address: "80 Feet Main Rd, opp. BDA Complex",
    bayNumber: "B1-2W-3",
    floor: "B1",
    zone: "Bike zone",
    category: "two-wheeler",
    plate: "KA 05 JH 2290",
    arrivalTime: "Yesterday, 6:10 PM",
    durationHours: 4,
    baseAmount: 35,
    totalAmount: 47,
    status: "completed",
    directions: "Take the left bike ramp from the main gate",
    graceMins: 15,
    createdAt: "Receipt",
    offlineSaved: true,
  },
];

export const INITIAL_OWNER_DEVICES: OwnerDevice[] = [
  { id: "GT-01", label: "Entry Boom Barrier", type: "Boom Barrier", location: "Gate A · Ground", status: "Online", lastPing: "Just now" },
  { id: "ANPR-01", label: "Entry Plate Camera", type: "ANPR Camera", location: "Gate A · Lane 1", status: "Online", lastPing: "12s ago" },
  { id: "QR-01", label: "Offline QR Reader", type: "QR Scanner", location: "Gate A · Kiosk", status: "Online", lastPing: "4s ago" },
  { id: "SNS-B1-07", label: "Parking Spot Sensor 07", type: "Bay Sensor", location: "B1 · Car zone A", status: "Warning", lastPing: "4m ago", battery: "18%" },
  { id: "SNS-B2-12", label: "Parking Spot Sensor 12", type: "Bay Sensor", location: "B2 · Car zone B", status: "Offline", lastPing: "2h ago", battery: "0%" },
];

export const DEMO_ADMIN_USERS: AdminUserRecord[] = [
  { id: "USR-101", name: "Aarav Verma", phone: "+91 98••• ••214", role: "Seeker", city: "Bengaluru", status: "Active", vehicleOrLots: "Car · KA 03 MQ 4821" },
  { id: "USR-102", name: "Kavita Deshmukh", phone: "+91 99••• ••801", role: "Owner", city: "Bengaluru", status: "Active", vehicleOrLots: "1 place · 48 spots" },
  { id: "USR-103", name: "Diya Menon", phone: "+91 97••• ••440", role: "Seeker", city: "Mumbai", status: "Active", vehicleOrLots: "Bike · MH 02 CL 9104" },
  { id: "USR-104", name: "Rohan Kulkarni", phone: "+91 96••• ••552", role: "Owner", city: "Bengaluru", status: "Active", vehicleOrLots: "1 place · 32 spots" },
  { id: "USR-105", name: "Vikram Sethi", phone: "+91 95••• ••009", role: "Seeker", city: "Pune", status: "Suspended", vehicleOrLots: "Car · MH 12 TR 3381" },
];

export const DEMO_ADMIN_DISPUTES: AdminDispute[] = [
  {
    id: "DSP-204",
    bookingId: "PK-4019",
    lotName: "100 Feet Road Plaza",
    issue: "Another vehicle was already parked in spot B1-C-02",
    amount: 90,
    reportedBy: "Seeker",
    status: "Open",
    createdAt: "25m ago",
  },
  {
    id: "DSP-201",
    bookingId: "PK-3988",
    lotName: "80 Feet Corner Deck",
    issue: "Extra time fee dispute — gate scanner took 14 mins at exit",
    amount: 25,
    reportedBy: "Seeker",
    status: "Investigating",
    createdAt: "2h ago",
  },
  {
    id: "DSP-194",
    bookingId: "PK-3890",
    lotName: "Church Street Terrace",
    issue: "Refund request after flight delay (booked but didn't come)",
    amount: 20,
    reportedBy: "Seeker",
    status: "Resolved",
    createdAt: "Yesterday",
  },
];

export const DEMO_WEEKLY_ANALYTICS = [
  { day: "Mon", bookings: 42, revenue: 3920 },
  { day: "Tue", bookings: 51, revenue: 4680 },
  { day: "Wed", bookings: 48, revenue: 4410 },
  { day: "Thu", bookings: 63, revenue: 5890 },
  { day: "Fri", bookings: 79, revenue: 7420 },
  { day: "Sat", bookings: 92, revenue: 8840 },
  { day: "Sun", bookings: 71, revenue: 6690 },
];

export function countSlots(slots: DemoSlot[], category?: VehicleCategory) {
  const scoped = category ? slots.filter((s) => s.category === category) : slots;
  return scoped.reduce(
    (acc, slot) => {
      acc.total += 1;
      acc[slot.status] += 1;
      return acc;
    },
    { total: 0, available: 0, occupied: 0, reserved: 0, blocked: 0 },
  );
}

export function formatTariffSummary(tariff: Tariff) {
  const hrLabel = tariff.baseHours === 1 ? "hour" : "hours";
  return `Price for first ${tariff.baseHours} ${hrLabel}: ${formatCurrency(tariff.baseAmount)} · Each extra hour: ${formatCurrency(tariff.additionalHourAmount)} · Most you pay in a day: ${formatCurrency(tariff.dailyMaximum)}`;
}

export const DEMO_CITY_LIST = ["Bengaluru", "Mumbai", "Pune", "Hyderabad", "Delhi NCR"];
