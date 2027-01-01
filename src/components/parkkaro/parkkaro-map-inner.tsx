import { useEffect } from "react";
import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import { Crosshair, Minus, Plus } from "lucide-react";
import "leaflet/dist/leaflet.css";

import { countSlots, type DemoLot } from "@/lib/parkkaro-data";
import { formatCurrency, type VehicleCategory } from "@/lib/parking-domain";

const MANDYA_CENTER: [number, number] = [12.5218, 76.8951];
const DEMO_USER_LOCATION: [number, number] = [12.5218, 76.8951];

export interface MapCenterLocation {
  lat: number;
  lng: number;
  label?: string | undefined;
}

export interface ParkKaroMapProps {
  lots: DemoLot[];
  selectedLotId?: string | undefined;
  vehicle: VehicleCategory;
  onSelectLot?: ((lotId: string) => void) | undefined;
  centerLocation?: MapCenterLocation | null | undefined;
  radiusMeters?: number | undefined;
  compact?: boolean | undefined;
  showControls?: boolean | undefined;
  showUserLocation?: boolean | undefined;
  interactive?: boolean | undefined;
  className?: string | undefined;
  draggablePin?: boolean | undefined;
  onPinChange?: ((lat: number, lng: number) => void) | undefined;
  hideParkingPins?: boolean | undefined;
}

function MapResizeController() {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize();
    const timer = window.setTimeout(() => map.invalidateSize(), 250);
    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [map]);

  return null;
}

function MapViewportController({
  lots,
  selectedLotId,
  centerLocation,
  radiusMeters,
  compact,
}: {
  lots: DemoLot[];
  selectedLotId?: string | undefined;
  centerLocation?: MapCenterLocation | null | undefined;
  radiusMeters?: number | undefined;
  compact?: boolean | undefined;
}) {
  const map = useMap();

  // Fit map cleanly to the 500m radius circle when centerLocation updates
  useEffect(() => {
    if (compact || !centerLocation) return;
    if (radiusMeters && radiusMeters > 0) {
      const bounds = L.latLng(centerLocation.lat, centerLocation.lng).toBounds(radiusMeters * 1.9);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 });
    } else {
      map.flyTo([centerLocation.lat, centerLocation.lng], 16, { duration: 0.7 });
    }
  }, [centerLocation?.lat, centerLocation?.lng, radiusMeters, compact, map]);

  // Smoothly pan to selected pin only when clicked (within same area)
  useEffect(() => {
    if (compact || !selectedLotId) return;
    const selected = lots.find((l) => l.id === selectedLotId);
    if (selected && !centerLocation) {
      map.flyTo([selected.lat, selected.lng], 14, { duration: 0.6 });
    }
  }, [lots, selectedLotId, centerLocation, compact, map]);

  return null;
}

function MapControls({
  defaultCenter,
  defaultZoom,
  radiusMeters,
}: {
  defaultCenter: [number, number];
  defaultZoom: number;
  radiusMeters?: number | undefined;
}) {
  const map = useMap();

  return (
    <div className="absolute top-3.5 right-3.5 z-[1000] flex flex-col overflow-hidden rounded-xl border border-pk-line bg-white/95 shadow-md backdrop-blur-md">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          map.zoomIn();
        }}
        className="grid h-8 w-8 place-items-center text-pk-green-dark transition-colors hover:bg-pk-pale cursor-pointer"
        title="Zoom in"
        aria-label="Zoom in"
      >
        <Plus className="h-4 w-4" strokeWidth={2.4} />
      </button>
      <div className="h-px w-full bg-pk-line" />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          map.zoomOut();
        }}
        className="grid h-8 w-8 place-items-center text-pk-green-dark transition-colors hover:bg-pk-pale cursor-pointer"
        title="Zoom out"
        aria-label="Zoom out"
      >
        <Minus className="h-4 w-4" strokeWidth={2.4} />
      </button>
      <div className="h-px w-full bg-pk-line" />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (radiusMeters && radiusMeters > 0) {
            const bounds = L.latLng(defaultCenter[0], defaultCenter[1]).toBounds(radiusMeters * 2.2);
            map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
          } else {
            map.flyTo(defaultCenter, defaultZoom, { duration: 0.7 });
          }
        }}
        className="grid h-8 w-8 place-items-center text-pk-green-dark transition-colors hover:bg-pk-pale cursor-pointer"
        title="Center on 500m area"
        aria-label="Center on 500m area"
      >
        <Crosshair className="h-4 w-4" strokeWidth={2.2} />
      </button>
    </div>
  );
}

function createUserLocationIcon() {
  const html = `
    <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;width:13px;height:13px;background:#2563EB;border-radius:9999px;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(37,99,235,0.5);z-index:2;"></div>
      <div style="position:absolute;width:24px;height:24px;background:rgba(59,130,246,0.28);border-radius:9999px;z-index:1;"></div>
    </div>
  `;
  return L.divIcon({ html, className: "", iconSize: [24, 24], iconAnchor: [12, 12] });
}

function createParkingPinIcon({
  priceText,
  freeText,
  isSelected,
  isFull,
  compact,
}: {
  priceText: string;
  freeText: string;
  isSelected: boolean;
  isFull: boolean;
  compact?: boolean | undefined;
}) {
  const bg = isSelected ? "#15463b" : "#ffffff";
  const border = isSelected ? "#15463b" : isFull ? "rgba(196,69,54,0.45)" : "rgba(21,70,59,0.22)";
  const primaryText = isSelected ? "#ffffff" : isFull ? "#b9382c" : "#15463b";
  const dotColor = isSelected ? "#b9f05e" : isFull ? "#b9382c" : "#1d8c61";
  const pad = isSelected ? "5px 10px" : compact ? "3px 6px" : "4px 8px";
  const fontSize = compact ? "10.5px" : "11.5px";

  const html = `
    <div style="
      display:inline-flex;
      flex-direction:column;
      align-items:center;
      transform:translate(-50%, -100%);
      cursor:pointer;
      user-select:none;
      font-family:'Plus Jakarta Sans',system-ui,sans-serif;
    ">
      <div style="
        display:flex;
        align-items:center;
        gap:4px;
        background:${bg};
        border:1.5px solid ${border};
        border-radius:999px;
        padding:${pad};
        box-shadow:${isSelected ? "0 8px 20px rgba(21,70,59,0.34)" : "0 3px 10px rgba(21,70,59,0.16)"};
        white-space:nowrap;
      ">
        <span style="width:6px;height:6px;border-radius:999px;background:${dotColor};flex-shrink:0;"></span>
        <span style="font-size:${fontSize};font-weight:700;color:${primaryText};line-height:1;">${priceText}</span>
        ${
          isSelected && freeText
            ? `<span style="font-size:10px;font-weight:600;color:#ffffff;background:rgba(255,255,255,0.2);padding:1px 5px;border-radius:999px;line-height:1.1;">${freeText}</span>`
            : ""
        }
      </div>
      <div style="
        width:0;
        height:0;
        border-left:4px solid transparent;
        border-right:4px solid transparent;
        border-top:5px solid ${isSelected ? "#15463b" : "#ffffff"};
        margin-top:-1px;
      "></div>
    </div>
  `;

  return L.divIcon({ html, className: "", iconSize: [0, 0], iconAnchor: [0, 0] });
}

/**
 * Fans out pins that sit very close together (< ~90m) so price pills never stack into an unreadable blob on phone screens.
 */
function spreadOverlappingPins(lots: DemoLot[]): Array<{ lot: DemoLot; lat: number; lng: number }> {
  const placed: Array<{ lot: DemoLot; lat: number; lng: number }> = [];
  const minSep = 0.0011; // ~120m visual separation

  for (const lot of lots) {
    let lat = lot.lat;
    let lng = lot.lng;
    let attempt = 0;

    while (
      attempt < 14 &&
      placed.some((p) => Math.hypot(p.lat - lat, p.lng - lng) < minSep * 0.82)
    ) {
      attempt++;
      const angle = attempt * 1.15;
      const radius = minSep * (0.58 + Math.floor(attempt / 6) * 0.55);
      lat = lot.lat + Math.sin(angle) * radius * 0.72;
      lng = lot.lng + Math.cos(angle) * radius;
    }

    placed.push({ lot, lat, lng });
  }
  return placed;
}

function createDraggablePinIcon() {
  const html = `
    <div style="position:relative;width:30px;height:38px;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:grab;">
      <div style="width:26px;height:26px;background:#15463b;border:3px solid #fff;border-radius:9999px;box-shadow:0 4px 12px rgba(21,70,59,0.4);display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;background:#b9f05e;border-radius:9999px;"></div>
      </div>
      <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid #15463b;margin-top:-2px;"></div>
    </div>
  `;
  return L.divIcon({ html, className: "", iconSize: [30, 38], iconAnchor: [15, 38] });
}

export default function ParkKaroMapInner({
  lots,
  selectedLotId,
  vehicle,
  onSelectLot,
  centerLocation,
  radiusMeters,
  compact = false,
  showControls = true,
  showUserLocation = true,
  interactive = true,
  draggablePin = false,
  onPinChange,
  hideParkingPins = false,
}: ParkKaroMapProps) {
  const defaultZoom = compact ? 11.7 : centerLocation ? 15 : 12.2;
  const activeCenter: [number, number] = centerLocation
    ? [centerLocation.lat, centerLocation.lng]
    : compact
      ? [12.5218, 76.8951]
      : MANDYA_CENTER;

  return (
    <MapContainer
      center={activeCenter}
      zoom={defaultZoom}
      scrollWheelZoom={interactive && !compact}
      dragging={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      zoomControl={false}
      attributionControl={false}
      className="h-full w-full z-0"
      style={{ height: "100%", width: "100%", background: "#edf4f1" }}
    >
      <MapResizeController />
      <MapViewportController
        lots={lots}
        selectedLotId={selectedLotId}
        centerLocation={centerLocation}
        radiusMeters={radiusMeters}
        compact={compact}
      />

      {/* Real road base map extracted from payana.si — NO bus stops, NO metro lines */}
      <TileLayer url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}" maxZoom={19} />

      {/* 500m search radius circle */}
      {centerLocation && radiusMeters && radiusMeters > 0 && (
        <Circle
          center={[centerLocation.lat, centerLocation.lng]}
          radius={radiusMeters}
          pathOptions={{
            color: "#1e6650",
            weight: 2,
            dashArray: "6 6",
            fillColor: "#2f7d69",
            fillOpacity: 0.12,
          }}
        />
      )}

      {/* User / searched center pin (draggable when picking owner location) */}
      {showUserLocation && (
        <Marker
          position={centerLocation ? [centerLocation.lat, centerLocation.lng] : DEMO_USER_LOCATION}
          icon={draggablePin ? createDraggablePinIcon() : createUserLocationIcon()}
          draggable={draggablePin}
          interactive={draggablePin || Boolean(centerLocation?.label)}
          eventHandlers={
            draggablePin && onPinChange
              ? {
                  dragend: (event) => {
                    const pos = event.target.getLatLng();
                    onPinChange(pos.lat, pos.lng);
                  },
                }
              : {}
          }
        >
          {centerLocation?.label && (
            <Tooltip direction="top" offset={[0, draggablePin ? -38 : -10]}>
              <span className="text-xs font-semibold">
                {draggablePin ? "Drag pin to exact gate" : centerLocation.label}
              </span>
            </Tooltip>
          )}
        </Marker>
      )}

      {!hideParkingPins &&
        spreadOverlappingPins(lots).map(({ lot, lat, lng }) => {
          const counts = countSlots(lot.slots, vehicle);
          const isFull = counts.available === 0;
          const isSelected = lot.id === selectedLotId;
          const tariff = lot.tariffs[vehicle];
          const priceText = isFull
            ? "Full"
            : isSelected
              ? `${formatCurrency(tariff.baseAmount)}/${tariff.baseHours}h`
              : formatCurrency(tariff.baseAmount);
          const freeText = isFull ? "" : `${counts.available} free`;

          return (
            <Marker
              key={lot.id}
              position={[lat, lng]}
              icon={createParkingPinIcon({
                priceText,
                freeText,
                isSelected,
                isFull,
                compact,
              })}
              eventHandlers={{
                click: () => onSelectLot?.(lot.id),
              }}
            />
          );
        })}

      {showControls && (
        <MapControls defaultCenter={activeCenter} defaultZoom={defaultZoom} radiusMeters={radiusMeters} />
      )}
    </MapContainer>
  );
}
