import { DEFAULT_TARIFFS } from "./parking-domain";
import type { DemoLot, DemoSlot, FloorCode, SlotVisualStatus } from "./parkkaro-data";

export interface GeoPlace {
  lat: number;
  lng: number;
  label: string;
  shortName: string;
}

export interface RealParkingResult {
  lots: DemoLot[];
  radiusUsedM: number;
  explicitCount: number;
  potentialCount: number;
  expandedRadius: boolean;
}

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
}

interface OverpassElement {
  id: number;
  type: "node" | "way" | "relation";
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

/** Exact real-world distance between two GPS points in meters. */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatDistanceLabel(meters?: number, km?: number): string {
  if (typeof meters === "number" && Number.isFinite(meters)) {
    return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(2)} km`;
  }
  return `${(km ?? 0).toFixed(1)} km`;
}

/** Geocode a manually entered address / neighbourhood in India via OpenStreetMap Nominatim. */
export async function geocodeLocation(query: string): Promise<GeoPlace[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&countrycodes=in&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error("Location search service did not respond.");
  }

  const items = (await res.json()) as NominatimItem[];
  return items.map((item) => {
    const parts = item.display_name.split(",").map((s) => s.trim());
    const shortName = item.name?.trim() || parts.slice(0, 2).join(", ") || trimmed;
    return {
      lat: Number(item.lat),
      lng: Number(item.lon),
      label: item.display_name,
      shortName,
    };
  });
}

/** Reverse geocode a GPS coordinate to a readable neighbourhood name. */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    const data = (await res.json()) as {
      display_name?: string;
      address?: {
        suburb?: string;
        neighbourhood?: string;
        road?: string;
        city?: string;
        town?: string;
        village?: string;
      };
    };
    const addr = data.address;
    if (addr) {
      const pieces = [
        addr.road,
        addr.neighbourhood || addr.suburb,
        addr.city || addr.town || addr.village,
      ].filter(Boolean);
      if (pieces.length > 0) return pieces.slice(0, 2).join(", ");
    }
    if (data.display_name) {
      return data.display_name.split(",").slice(0, 2).join(", ").trim();
    }
  } catch {
    // fallback to coordinates silently
  }
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

function buildDeterministicSlots(seedId: string, floorsCount: 1 | 2): DemoSlot[] {
  const floors: FloorCode[] = floorsCount === 2 ? ["B1", "B2"] : ["B1"];

  const pattern: SlotVisualStatus[] = [
    "available",
    "occupied",
    "available",
    "reserved",
    "available",
    "occupied",
    "available",
    "blocked",
    "available",
    "reserved",
    "occupied",
    "available",
  ];

  let hash = 0;
  for (let i = 0; i < seedId.length; i++) {
    hash = (hash * 31 + seedId.charCodeAt(i)) % 997;
  }

  return floors.flatMap((floor, fIdx) =>
    Array.from({ length: 16 }, (_, idx) => {
      const isTwoWheeler = idx < 6;
      const zone = isTwoWheeler ? "Bike zone" : idx < 11 ? "Car zone A" : "Car zone B";
      const status = pattern[(hash + idx * 3 + fIdx * 5) % pattern.length] ?? "available";
      const code = isTwoWheeler ? `2W-${idx + 1}` : `C-${String(idx - 5).padStart(2, "0")}`;
      return {
        id: `${seedId}-${floor}-${code}`,
        bayNumber: `${floor}-${code}`,
        floor,
        zone,
        category: isTwoWheeler ? "two-wheeler" : "four-wheeler",
        status,
        sensorId: `PK-${fIdx + 1}${String(idx + 1).padStart(2, "0")}`,
        evReady: idx === 11,
      };
    }),
  );
}

interface FacilityMeta {
  kind: "explicit" | "potential";
  badge: string;
  floors: 1 | 2;
  photos: string[];
}

function classifyElement(tags: Record<string, string>): FacilityMeta | null {
  if (tags["amenity"] === "parking") {
    const raw = (tags["parking"] ?? "surface").replaceAll("_", " ").toLowerCase();
    const isMulti = raw === "multi-storey" || raw === "underground";
    return {
      kind: "explicit",
      badge: raw.charAt(0).toUpperCase() + raw.slice(1) + " parking",
      floors: isMulti ? 2 : 1,
      photos: isMulti
        ? ["/images/parking-covered.jpg", "/images/parking-mixed.jpg"]
        : ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
    };
  }

  if (tags["shop"] === "mall" || tags["shop"] === "department_store") {
    return {
      kind: "potential",
      badge: "Mall · Potential parking",
      floors: 2,
      photos: ["/images/parking-covered.jpg", "/images/parking-mixed.jpg"],
    };
  }
  if (tags["shop"] === "supermarket") {
    return {
      kind: "potential",
      badge: "Supermarket · Potential parking",
      floors: 1,
      photos: ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
    };
  }
  if (tags["railway"] === "station" || tags["amenity"] === "bus_station" || tags["public_transport"] === "station") {
    return {
      kind: "potential",
      badge: "Transit hub · Potential parking",
      floors: 2,
      photos: ["/images/parking-covered.jpg", "/images/parking-rooftop.jpg"],
    };
  }
  if (tags["amenity"] === "hospital" || tags["amenity"] === "clinic") {
    return {
      kind: "potential",
      badge: "Hospital · Potential parking",
      floors: 2,
      photos: ["/images/parking-covered.jpg", "/images/parking-mixed.jpg"],
    };
  }
  if (tags["amenity"] === "university" || tags["amenity"] === "college") {
    return {
      kind: "potential",
      badge: "Campus · Potential parking",
      floors: 1,
      photos: ["/images/parking-rooftop.jpg", "/images/parking-mixed.jpg"],
    };
  }
  if (tags["tourism"] === "hotel") {
    return {
      kind: "potential",
      badge: "Hotel · Potential parking",
      floors: 2,
      photos: ["/images/parking-covered.jpg", "/images/parking-rooftop.jpg"],
    };
  }
  if (tags["amenity"] === "cinema" || tags["amenity"] === "marketplace" || tags["leisure"] === "stadium") {
    return {
      kind: "potential",
      badge:
        tags["amenity"] === "cinema"
          ? "Cinema · Potential parking"
          : tags["amenity"] === "marketplace"
            ? "Market · Potential parking"
            : "Venue · Potential parking",
      floors: 1,
      photos: ["/images/parking-mixed.jpg", "/images/parking-rooftop.jpg"],
    };
  }
  if (tags["amenity"] === "place_of_worship") {
    return {
      kind: "potential",
      badge: "Landmark · Potential parking",
      floors: 1,
      photos: ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
    };
  }
  if (tags["office"] || tags["building"] === "commercial" || tags["landuse"] === "commercial") {
    return {
      kind: "potential",
      badge: "Commercial · Potential parking",
      floors: 2,
      photos: ["/images/parking-covered.jpg", "/images/parking-rooftop.jpg"],
    };
  }
  if (tags["amenity"] === "fuel") {
    return {
      kind: "potential",
      badge: "Fuel station · Potential parking",
      floors: 1,
      photos: ["/images/parking-mixed.jpg", "/images/parking-covered.jpg"],
    };
  }
  return null;
}

async function queryOverpass(lat: number, lng: number, radiusMeters: number): Promise<OverpassElement[]> {
  const query = `
[out:json][timeout:20];
(
  node["amenity"="parking"](around:${radiusMeters},${lat},${lng});
  way["amenity"="parking"](around:${radiusMeters},${lat},${lng});
  relation["amenity"="parking"](around:${radiusMeters},${lat},${lng});
  nwr["shop"~"^(mall|department_store|supermarket)$"](around:${radiusMeters},${lat},${lng});
  nwr["amenity"~"^(hospital|university|college|cinema|marketplace|bus_station|place_of_worship|fuel)$"](around:${radiusMeters},${lat},${lng});
  nwr["railway"="station"](around:${radiusMeters},${lat},${lng});
  nwr["tourism"="hotel"](around:${radiusMeters},${lat},${lng});
  nwr["building"="commercial"]["name"](around:${radiusMeters},${lat},${lng});
  nwr["office"]["name"](around:${radiusMeters},${lat},${lng});
  nwr["leisure"="stadium"](around:${radiusMeters},${lat},${lng});
);
out center tags 60;
`.trim();

  let lastError: unknown = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!res.ok) {
        lastError = new Error(`Overpass responded with ${res.status}`);
        continue;
      }
      const json = (await res.json()) as { elements?: OverpassElement[] };
      return json.elements ?? [];
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError ?? new Error("Overpass lookup failed");
}

function normalizeElements(
  elements: OverpassElement[],
  lat: number,
  lng: number,
  radiusMeters: number,
  areaLabel: string,
): DemoLot[] {
  const seen = new Set<string>();
  const lots: DemoLot[] = [];

  for (const el of elements) {
    const pLat = el.lat ?? el.center?.lat;
    const pLng = el.lon ?? el.center?.lon;
    if (typeof pLat !== "number" || typeof pLng !== "number") continue;

    const tags = el.tags ?? {};
    const meta = classifyElement(tags);
    if (!meta) continue;
    // Skip unnamed private/tiny lots
    if (meta.kind === "explicit" && tags["access"] === "private" && !tags["name"]) continue;
    // For potential facilities, require a recognizable name so the list stays meaningful
    if (meta.kind === "potential" && !tags["name"]?.trim()) continue;

    const distM = haversineMeters(lat, lng, pLat, pLng);
    if (distM > radiusMeters + 40) continue;

    const name =
      tags["name"]?.trim() ||
      tags["operator"]?.trim() ||
      `${meta.badge} (${distM} m)`;

    const dedupeKey = `${name.toLowerCase().replaceAll(/\s+/g, "")}-${Math.round(pLat * 500)}-${Math.round(pLng * 500)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const parsedCap = tags["capacity"] ? Number.parseInt(tags["capacity"], 10) : undefined;
    const capacity = parsedCap && Number.isFinite(parsedCap) ? parsedCap : undefined;

    const streetParts = [tags["addr:street"], tags["addr:suburb"] || areaLabel].filter(Boolean);
    const address = streetParts.length > 0 ? streetParts.join(", ") : `${areaLabel} (${distM} m away)`;
    const hours = tags["opening_hours"]?.trim() || "Hours vary by facility";
    const fee = tags["fee"] === "no" ? "Free (OSM)" : tags["fee"] === "yes" ? "Paid (OSM)" : undefined;

    const amenities = [meta.badge];
    if (meta.kind === "potential") amenities.push("ParkKaro-ready facility");
    if (capacity) amenities.push(`OSM capacity: ${capacity}`);
    if (fee) amenities.push(fee);

    const id = `osm-${el.type}-${el.id}`;
    const floors: FloorCode[] = meta.floors === 2 ? ["B1", "B2"] : ["B1"];

    lots.push({
      id,
      name,
      area: areaLabel,
      city: "India",
      address,
      distanceKm: Number((distM / 1000).toFixed(2)),
      distanceM: distM,
      source: meta.kind === "explicit" ? "osm" : "osm-potential",
      osmParkingType: meta.badge,
      osmCapacity: capacity,
      osmFee: fee,
      driveMins: Math.max(1, Math.round(distM / 250)),
      walkMins: Math.max(1, Math.round(distM / 78)),
      hours,
      is24x7: hours.toLowerCase().includes("24/7"),
      photos: meta.photos,
      amenities,
      directions: [
        `Head ${distM} m (${Math.max(1, Math.round(distM / 78))} min walk) from ${areaLabel}.`,
        meta.kind === "potential"
          ? "Potential ParkKaro partner facility — floor layout shown below."
          : "Mapped parking area from OpenStreetMap.",
      ],
      gracePeriodMins: 15,
      noShowRule: "We hold your spot for 15 mins after your start time.",
      overstayRule: "Each extra hour adds to your bill after the free 15 mins.",
      mapX: 50,
      mapY: 50,
      lat: pLat,
      lng: pLng,
      tariffs: {
        "two-wheeler": { ...DEFAULT_TARIFFS["two-wheeler"] },
        "four-wheeler": { ...DEFAULT_TARIFFS["four-wheeler"] },
      },
      twoWheelerPercent: 45,
      floors,
      gateName: `${name} · Entry`,
      verificationStatus: meta.kind === "explicit" ? "Verified" : "Pending review",
      ownerName: meta.kind === "explicit" ? "OpenStreetMap parking" : "Potential facility (OSM)",
      slots: buildDeterministicSlots(id, meta.floors),
    });
  }

  // Sort explicit mapped parking first, then potential facilities, both closest-first
  return lots
    .sort((a, b) => {
      if (a.source !== b.source) {
        return a.source === "osm" ? -1 : 1;
      }
      return (a.distanceM ?? 0) - (b.distanceM ?? 0);
    })
    .slice(0, 20);
}

/**
 * Fetch REAL mapped parking AND potential parking facilities (malls, stations,
 * hospitals, campuses, hotels, markets, commercial buildings) within `radiusMeters`.
 * Automatically expands to 1,200 m only if zero spots exist inside 500 m.
 */
export async function fetchNearbyRealParking(
  lat: number,
  lng: number,
  radiusMeters = 500,
  areaLabel = "Selected area",
): Promise<RealParkingResult> {
  const firstElements = await queryOverpass(lat, lng, radiusMeters);
  let lots = normalizeElements(firstElements, lat, lng, radiusMeters, areaLabel);
  let radiusUsedM = radiusMeters;
  let expandedRadius = false;

  if (lots.length === 0 && radiusMeters < 1200) {
    radiusUsedM = 1200;
    expandedRadius = true;
    const widerElements = await queryOverpass(lat, lng, radiusUsedM);
    lots = normalizeElements(widerElements, lat, lng, radiusUsedM, areaLabel);
  }

  const explicitCount = lots.filter((l) => l.source === "osm").length;
  const potentialCount = lots.filter((l) => l.source === "osm-potential").length;

  return {
    lots,
    radiusUsedM,
    explicitCount,
    potentialCount,
    expandedRadius,
  };
}
