import { useMemo, useState } from "react";
import {
  Accessibility,
  ArrowRight,
  Bike,
  Building2,
  CalendarDays,
  CarFront,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  CreditCard,
  Map,
  MapPin,
  Navigation,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  TicketCheck,
  Wifi,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  calculateParkingCharge,
  createDemoBays,
  DEFAULT_TARIFFS,
  extendParkingSession,
  formatCurrency,
  type ParkingBay,
  type VehicleCategory,
} from "@/lib/parking-domain";

type DriverRole = "admin" | "operator" | "driver";
type DriverPage = "explore" | "bookings" | "payments";
type BookingStatus = "Active" | "Confirmed" | "Completed";

interface DriverFacility {
  id: string;
  name: string;
  address: string;
  distance: string;
  walkTime: string;
  available: number;
  rating: string;
  twoWheelerSpaces: number;
  fourWheelerSpaces: number;
  floors: { name: string; available: number }[];
  amenities: string[];
  accessible: boolean;
  mapX: number;
  mapY: number;
}

interface DriverBooking {
  id: string;
  facilityName: string;
  bay: string;
  plate: string;
  category: VehicleCategory;
  arrival: string;
  durationHours: number;
  amount: number;
  status: BookingStatus;
}

const meridianFacility: DriverFacility = {
  id: "meridian",
  name: "Meridian Square",
  address: "12 Residency Road, Bengaluru",
  distance: "1.2 km",
  walkTime: "12 min walk",
  available: 286,
  rating: "4.9",
  twoWheelerSpaces: 72,
  fourWheelerSpaces: 214,
  floors: [
    { name: "B1 · Ground access", available: 108 },
    { name: "B2 · Covered", available: 96 },
    { name: "B3 · Rooftop", available: 82 },
  ],
  amenities: ["24/7 security", "CCTV", "EV charging"],
  accessible: true,
  mapX: 48,
  mapY: 41,
};

const driverFacilities: DriverFacility[] = [
  meridianFacility,
  {
    id: "northstar",
    name: "Northstar Galleria",
    address: "88 MG Road, Bengaluru",
    distance: "2.8 km",
    walkTime: "8 min walk",
    available: 142,
    rating: "4.8",
    twoWheelerSpaces: 38,
    fourWheelerSpaces: 104,
    floors: [
      { name: "B1 · Main entrance", available: 64 },
      { name: "B2 · Covered", available: 52 },
      { name: "B3 · Premium", available: 26 },
    ],
    amenities: ["24/7 security", "CCTV", "Valet desk"],
    accessible: true,
    mapX: 69,
    mapY: 29,
  },
  {
    id: "lakeview",
    name: "Lakeview Business Park",
    address: "5 Ulsoor Lake Road, Bengaluru",
    distance: "4.1 km",
    walkTime: "16 min walk",
    available: 94,
    rating: "4.7",
    twoWheelerSpaces: 24,
    fourWheelerSpaces: 70,
    floors: [
      { name: "B1 · Visitor", available: 36 },
      { name: "B2 · Covered", available: 33 },
      { name: "B3 · Open air", available: 25 },
    ],
    amenities: ["CCTV", "EV charging", "Restrooms"],
    accessible: false,
    mapX: 25,
    mapY: 67,
  },
];

const initialBooking: DriverBooking = {
  id: "PG-2841",
  facilityName: "Meridian Square",
  bay: "B1-014",
  plate: "KA 03 MN 4821",
  category: "four-wheeler",
  arrival: "09:15 AM",
  durationHours: 3,
  amount: 90,
  status: "Active",
};

const vehicleLabel = (category: VehicleCategory) => category === "two-wheeler" ? "Two-wheeler" : "Four-wheeler";

export function DriverApp({
  role,
  onRoleChange,
  onNotify,
}: {
  role: "driver";
  onRoleChange: (role: DriverRole) => void;
  onNotify: (message: string) => void;
}) {
  const [page, setPage] = useState<DriverPage>("explore");
  const [query, setQuery] = useState("");
  const [facilityId, setFacilityId] = useState(meridianFacility.id);
  const [category, setCategory] = useState<VehicleCategory>("four-wheeler");
  const [arrival, setArrival] = useState("10:30");
  const [hours, setHours] = useState(3);
  const [bayId, setBayId] = useState("");
  const [mapView, setMapView] = useState(false);
  const [bookings, setBookings] = useState<DriverBooking[]>([initialBooking]);
  const [passBooking, setPassBooking] = useState<DriverBooking | null>(null);
  const [passOpen, setPassOpen] = useState(false);

  const visibleFacilities = useMemo(() => driverFacilities.filter((facility) =>
    `${facility.name} ${facility.address}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [query]);
  const selectedFacility = driverFacilities.find((facility) => facility.id === facilityId) ?? meridianFacility;
  const availableBays = useMemo<ParkingBay[]>(() => createDemoBays().filter((bay) =>
    bay.status === "available" && bay.category === category,
  ), [category]);
  const selectedBay = availableBays.find((bay) => bay.id === bayId) ?? availableBays[0];
  const estimatedTotal = calculateParkingCharge(hours, DEFAULT_TARIFFS[category]);

  const makeReservation = () => {
    if (!selectedBay) {
      onNotify(`There are no ${vehicleLabel(category).toLowerCase()} bays available right now.`);
      return;
    }

    const reservation: DriverBooking = {
      id: `PG-${2841 + bookings.length}`,
      facilityName: selectedFacility.name,
      bay: selectedBay.id,
      plate: category === "two-wheeler" ? "KA 05 AB 1183" : "KA 03 MN 4821",
      category,
      arrival: new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(`2000-01-01T${arrival}:00`)),
      durationHours: hours,
      amount: estimatedTotal,
      status: "Confirmed",
    };

    setBookings((current) => [reservation, ...current]);
    setPassBooking(reservation);
    setPassOpen(true);
    setPage("bookings");
    onNotify("Reservation confirmed. Your digital pass is ready.");
  };

  const extendBooking = (bookingId: string) => {
    setBookings((current) => current.map((booking) => booking.id === bookingId
      ? { ...booking, ...extendParkingSession(booking.durationHours, DEFAULT_TARIFFS[booking.category]) }
      : booking,
    ));
    onNotify("One hour has been added to your parking session.");
  };

  const openPass = (booking: DriverBooking) => {
    setPassBooking(booking);
    setPassOpen(true);
  };

  return (
    <div className="driver-app">
      <header className="driver-header">
        <a className="driver-brand" href="/" aria-label="ParkGrid home">
          <span className="driver-brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>park<span>grid</span></span>
          <small>DRIVER</small>
        </a>
        <div className="driver-current-location"><MapPin aria-hidden="true" /><span><small>YOUR AREA</small><strong>Indiranagar, Bengaluru</strong></span><ChevronDown aria-hidden="true" /></div>
        <div className="driver-header-actions">
          <div className="driver-role-switch" role="group" aria-label="Choose a ParkGrid demo experience">
            {(["admin", "operator", "driver"] as const).map((nextRole) => (
              <button key={nextRole} type="button" className={role === nextRole ? "is-active" : ""} aria-pressed={role === nextRole} onClick={() => onRoleChange(nextRole)}>
                {nextRole.charAt(0).toUpperCase() + nextRole.slice(1)}
              </button>
            ))}
          </div>
          <span className="driver-avatar" aria-label="Signed in as Ananya Rao">AR</span>
        </div>
      </header>

      <main className="driver-main">
        <section className="driver-welcome">
          <div className="driver-welcome-copy">
            <span className="driver-eyebrow"><Sparkles aria-hidden="true" /> PARKING, MADE EASY</span>
            <h1>{page === "explore" ? <>A better place<br />to <em>park</em> starts here.</> : page === "bookings" ? <>Your parking,<br /><em>all in one place.</em></> : <>Every trip,<br /><em>clearly accounted for.</em></>}</h1>
            <p>{page === "explore" ? "Find a spot near where life is taking you." : page === "bookings" ? "Your passes and parking sessions, ready when you are." : "A simple, secure record of your demo parking payments."}</p>
            <div className="driver-trust-row"><span><ShieldCheck aria-hidden="true" /> Secure reservations</span><span><CheckCircle2 aria-hidden="true" /> Upfront pricing</span></div>
          </div>
          <div className="driver-welcome-art" aria-hidden="true">
            <div className="driver-art-sun" />
            <div className="driver-art-road"><i /><i /><i /></div>
            <div className="driver-art-tower"><i /><i /><i /><i /><i /><i /></div>
            <div className="driver-art-card"><span><MapPin /></span><div><strong>Good morning, Ananya</strong><small>286 spaces nearby</small></div><ChevronRight /></div>
            <span className="driver-art-vehicle"><CarFront /></span>
          </div>
        </section>

        <nav className="driver-page-nav" aria-label="Driver pages">
          <button type="button" className={page === "explore" ? "is-active" : ""} aria-current={page === "explore" ? "page" : undefined} onClick={() => setPage("explore")}><Map aria-hidden="true" />Find parking</button>
          <button type="button" className={page === "bookings" ? "is-active" : ""} aria-current={page === "bookings" ? "page" : undefined} onClick={() => setPage("bookings")}><TicketCheck aria-hidden="true" />My bookings<span>{bookings.length}</span></button>
          <button type="button" className={page === "payments" ? "is-active" : ""} aria-current={page === "payments" ? "page" : undefined} onClick={() => setPage("payments")}><CreditCard aria-hidden="true" />Payments</button>
        </nav>

        {page === "explore" ? (
          <>
            <section className="driver-search-panel" aria-label="Find nearby parking">
              <label className="driver-location-search"><Search aria-hidden="true" /><Input aria-label="Search by place or address" value={query} onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Where are you headed?" /><button type="button" aria-label="Use current location" onClick={() => { setQuery(""); onNotify("Showing parking near Indiranagar, Bengaluru."); }}><Navigation aria-hidden="true" /></button></label>
              <span className="driver-search-divider" />
              <label className="driver-vehicle-search"><span>VEHICLE</span><Select value={category} onValueChange={(value) => { if (value === "two-wheeler" || value === "four-wheeler") setCategory(value); }}><SelectTrigger aria-label="Choose vehicle"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="four-wheeler">Four-wheeler</SelectItem><SelectItem value="two-wheeler">Two-wheeler</SelectItem></SelectContent></Select></label>
              <button className="driver-find-button" type="button" onClick={() => document.getElementById("nearby-parking")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Find a spot <ArrowRight aria-hidden="true" /></button>
            </section>

            <div className="driver-results-heading" id="nearby-parking">
              <div><p className="driver-section-kicker">PARKING NEAR YOU</p><h2>Nearby places <span>{visibleFacilities.length} options</span></h2></div>
              <div className="driver-view-toggle" role="group" aria-label="Choose parking display">
                <button type="button" className={!mapView ? "is-active" : ""} aria-pressed={!mapView} onClick={() => setMapView(false)}><Building2 aria-hidden="true" />List</button>
                <button type="button" className={mapView ? "is-active" : ""} aria-pressed={mapView} onClick={() => setMapView(true)}><Map aria-hidden="true" />Map</button>
              </div>
            </div>

            <div className="driver-discovery-grid">
              <section className="driver-results-column" aria-label={mapView ? "Nearby parking map" : "Nearby parking facilities"}>
                {mapView ? (
                  <div className="driver-map-frame">
                    <div className="driver-map-label"><span className="driver-live-dot" />NEARBY PARKING <span>·</span> 3 LOCATIONS</div>
                    <TransformWrapper initialScale={0.88} minScale={0.6} maxScale={1.8} centerOnInit wheel={{ step: 0.06 }} pinch={{ step: 4 }}>
                      {({ zoomIn, zoomOut, resetTransform }) => (
                        <>
                          <div className="driver-map-controls" role="group" aria-label="Map controls">
                            <button type="button" aria-label="Zoom in map" onClick={() => zoomIn()}><Plus aria-hidden="true" /></button>
                            <button type="button" aria-label="Zoom out map" onClick={() => zoomOut()}><span aria-hidden="true">−</span></button>
                            <button type="button" aria-label="Reset map view" onClick={() => resetTransform()}><RotateCcw aria-hidden="true" /></button>
                          </div>
                          <TransformComponent wrapperStyle={{ width: "100%", height: "100%" }} contentStyle={{ width: 760, height: 420 }}>
                            <div className="driver-city-map" aria-label="Illustrated map of nearby Bengaluru parking locations">
                              <div className="driver-map-water" />
                              <span className="driver-map-road road-a" /><span className="driver-map-road road-b" /><span className="driver-map-road road-c" /><span className="driver-map-road road-d" />
                              <span className="driver-map-park park-a">CUBBON PARK</span><span className="driver-map-park park-b">ULSOOR LAKE</span>
                              <span className="driver-map-district district-a">INDIRANAGAR</span><span className="driver-map-district district-b">MG ROAD</span>
                              {driverFacilities.map((facility) => (
                                <button key={facility.id} type="button" className={`driver-map-pin ${facility.id === facilityId ? "is-selected" : ""}`} style={{ left: `${facility.mapX}%`, top: `${facility.mapY}%` }} onClick={() => setFacilityId(facility.id)} aria-label={`Select ${facility.name}, ${facility.available} spaces available`}>
                                  <span><MapPin aria-hidden="true" /></span><strong>{facility.name}</strong><small>{facility.available} open</small>
                                </button>
                              ))}
                              <span className="driver-you-are-here"><i />YOU ARE HERE</span>
                            </div>
                          </TransformComponent>
                        </>
                      )}
                    </TransformWrapper>
                    <div className="driver-map-foot"><span><span className="driver-live-dot" />Availability refreshes live in this demo</span><span>Scroll or pinch to zoom · Drag to move</span></div>
                  </div>
                ) : (
                  <div className="driver-facility-list">
                    {visibleFacilities.map((facility, index) => (
                      <article key={facility.id} className={`driver-facility-card ${facility.id === facilityId ? "is-selected" : ""}`}>
                        <div className={`driver-facility-illustration illustration-${index + 1}`} aria-hidden="true"><Building2 /><span>{index === 0 ? "MS" : index === 1 ? "NG" : "LB"}</span><i /></div>
                        <div className="driver-facility-info">
                          <div className="driver-facility-title-row"><div><h3>{facility.name}</h3><span><MapPin aria-hidden="true" />{facility.distance} away <i>·</i> {facility.walkTime}</span></div><span className="driver-rating"><Star aria-hidden="true" />{facility.rating}</span></div>
                          <p className="driver-facility-address">{facility.address}</p>
                          <div className="driver-facility-details"><span><i className="driver-open-dot" />{facility.available} spaces open</span><span><CarFront aria-hidden="true" />{facility.fourWheelerSpaces} cars</span><span><Bike aria-hidden="true" />{facility.twoWheelerSpaces} bikes</span></div>
                          <div className="driver-facility-footer"><span className="driver-facility-price"><strong>{formatCurrency(calculateParkingCharge(3, DEFAULT_TARIFFS[category]))}</strong><small>for first 3 hours</small></span><button type="button" className={facility.id === facilityId ? "is-selected" : ""} onClick={() => setFacilityId(facility.id)}>{facility.id === facilityId ? "Selected" : "Choose facility"}<ChevronRight aria-hidden="true" /></button></div>
                        </div>
                      </article>
                    ))}
                    {visibleFacilities.length === 0 ? <div className="driver-empty-state"><Search aria-hidden="true" /><strong>No parking places found</strong><span>Try a nearby landmark or another address.</span></div> : null}
                  </div>
                )}
                <div className="driver-nearby-note"><Navigation aria-hidden="true" /><span>Distances are from your current area in Indiranagar.</span><button type="button" onClick={() => { setQuery(""); onNotify("Showing parking closest to your current area."); }}>Update location</button></div>
              </section>

              <aside className="driver-booking-panel" aria-label="Reservation details">
                <div className="driver-booking-panel-heading"><span className="driver-panel-icon"><TicketCheck aria-hidden="true" /></span><div><p className="driver-section-kicker">QUICK RESERVATION</p><h2>Save your spot</h2></div></div>
                <div className="driver-selected-place"><span className="driver-selected-place-icon"><Building2 aria-hidden="true" /></span><div><strong>{selectedFacility.name}</strong><small><MapPin aria-hidden="true" />{selectedFacility.distance} away · {selectedFacility.available} spaces</small></div><button type="button" aria-label="Change facility" onClick={() => document.getElementById("nearby-parking")?.scrollIntoView({ behavior: "smooth", block: "start" })}><ChevronDown aria-hidden="true" /></button></div>
                <div className="driver-facility-details-panel">
                  <span className="driver-field-label">FLOOR AVAILABILITY</span>
                  <div className="driver-floor-list">{selectedFacility.floors.map((floor) => <span key={floor.name}><span>{floor.name}</span><strong>{floor.available} open</strong></span>)}</div>
                  <div className="driver-selected-amenities">{selectedFacility.amenities.map((amenity) => <span key={amenity}><ShieldCheck aria-hidden="true" />{amenity}</span>)}</div>
                </div>
                <div className="driver-booking-field"><span className="driver-field-label">CHOOSE A BAY</span><Select value={selectedBay?.id ?? "none"} onValueChange={setBayId}><SelectTrigger aria-label="Choose an available parking bay"><SelectValue /></SelectTrigger><SelectContent>{availableBays.slice(0, 10).map((bay) => <SelectItem key={bay.id} value={bay.id}>{bay.id} · {bay.floor} · Available</SelectItem>)}{availableBays.length === 0 ? <SelectItem value="none" disabled>No spaces available</SelectItem> : null}</SelectContent></Select></div>
                <div className="driver-booking-row">
                  <label className="driver-booking-field"><span className="driver-field-label"><CalendarDays aria-hidden="true" /> ARRIVAL</span><Input aria-label="Arrival time" type="time" value={arrival} onChange={(event) => setArrival(event.currentTarget.value)} /></label>
                  <div className="driver-booking-field"><span className="driver-field-label"><Clock3 aria-hidden="true" /> DURATION</span><div className="driver-hours-stepper"><button type="button" aria-label="Decrease duration" disabled={hours <= 1} onClick={() => setHours((current) => Math.max(1, current - 1))}>−</button><strong>{hours} {hours === 1 ? "hour" : "hours"}</strong><button type="button" aria-label="Increase duration" disabled={hours >= 24} onClick={() => setHours((current) => Math.min(24, current + 1))}><Plus aria-hidden="true" /></button></div></div>
                </div>
                <div className="driver-estimate-row"><span>Estimated total <small>{vehicleLabel(category)} · {hours} {hours === 1 ? "hour" : "hours"}</small></span><strong>{formatCurrency(estimatedTotal)}</strong></div>
                <button className="driver-confirm-button" type="button" disabled={!selectedBay} onClick={makeReservation}>Confirm reservation <ArrowRight aria-hidden="true" /></button>
                <p className="driver-demo-payment-note"><ShieldCheck aria-hidden="true" />Demo reservation · No payment is charged</p>
                <div className="driver-amenities-row"><span><ShieldCheck aria-hidden="true" />Secure</span><span><Wifi aria-hidden="true" />Connected</span><span><Accessibility aria-hidden="true" />{selectedFacility.accessible ? "Accessible" : "Standard access"}</span></div>
              </aside>
            </div>
          </>
        ) : page === "bookings" ? (
          <section className="driver-bookings-content">
            <div className="driver-results-heading"><div><p className="driver-section-kicker">YOUR PARKING</p><h2>Bookings <span>{bookings.length} total</span></h2></div><button className="driver-link-button" type="button" onClick={() => setPage("explore")}>Find another spot <ArrowRight aria-hidden="true" /></button></div>
            {bookings.map((booking) => (
              <article className="driver-booking-card" key={booking.id}>
                <div className="driver-booking-card-top"><span className={`driver-booking-status status-${booking.status.toLowerCase()}`}><i />{booking.status}</span><span className="driver-booking-reference">{booking.id}</span></div>
                <div className="driver-booking-card-main"><div className="driver-booking-card-icon"><CarFront aria-hidden="true" /></div><div className="driver-booking-card-copy"><h3>{booking.facilityName}</h3><p><MapPin aria-hidden="true" />{booking.bay} <span>·</span> {booking.plate}</p><small><CalendarDays aria-hidden="true" />Today, {booking.arrival} <span>·</span> {booking.durationHours} hrs</small></div><strong className="driver-booking-amount">{formatCurrency(booking.amount)}</strong></div>
                <div className="driver-booking-card-actions"><button type="button" className="driver-pass-button" onClick={() => openPass(booking)}><QrCode aria-hidden="true" />View QR pass</button>{booking.status !== "Completed" && booking.durationHours < 24 ? <button type="button" className="driver-extend-button" onClick={() => extendBooking(booking.id)}><Plus aria-hidden="true" />Extend by 1 hour</button> : null}</div>
              </article>
            ))}
          </section>
        ) : (
          <section className="driver-payments-content">
            <div className="driver-results-heading"><div><p className="driver-section-kicker">PAYMENT HISTORY</p><h2>All settled up <span>Demo wallet</span></h2></div><span className="driver-payment-method"><CreditCard aria-hidden="true" />UPI ending 2480</span></div>
            <article className="driver-wallet-card"><span className="driver-wallet-icon"><CreditCard aria-hidden="true" /></span><div><span>DEMO PAYMENT METHOD</span><strong>UPI ···· 2480</strong><small>Secure checkout simulation</small></div><CheckCircle2 aria-hidden="true" /></article>
            <div className="driver-payment-list">
              <div className="driver-payment-list-heading"><h3>Recent activity</h3><span>{bookings.length + 2} transactions</span></div>
              {[...bookings, { ...initialBooking, id: "PG-2718", facilityName: "Northstar Galleria", amount: 165, status: "Completed" as const, arrival: "Yesterday, 02:10 PM" }, { ...initialBooking, id: "PG-2682", facilityName: "Lakeview Business Park", amount: 90, status: "Completed" as const, arrival: "Dec 22, 11:30 AM" }].map((booking) => (
                <div className="driver-payment-row" key={booking.id}><span className="driver-payment-success"><Check aria-hidden="true" /></span><div><strong>{booking.facilityName}</strong><small>{booking.id} · {booking.arrival} · Demo UPI</small></div><span><strong>{formatCurrency(booking.amount)}</strong><small>Paid in demo mode</small></span></div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="driver-footer"><a className="driver-footer-brand" href="/">park<span>grid</span></a><span>Thoughtful parking for every trip.</span><span className="driver-footer-demo"><i /> DEMO EXPERIENCE</span></footer>

      <Dialog open={passOpen} onOpenChange={setPassOpen}>
        <DialogContent className="driver-pass-dialog">
          <DialogHeader>
            <div className="driver-pass-success"><CheckCircle2 aria-hidden="true" /></div>
            <DialogTitle>Your spot is saved</DialogTitle>
            <DialogDescription>Show this digital pass when you arrive. This is a demo reservation.</DialogDescription>
          </DialogHeader>
          {passBooking ? <div className="driver-pass-content"><div className="driver-qr-wrap"><QRCodeSVG value={`PARKGRID:${passBooking.id}:${passBooking.bay}`} size={192} level="M" includeMargin bgColor="#ffffff" fgColor="#123832" /></div><div className="driver-pass-id">{passBooking.id}</div><div className="driver-pass-details"><span><Building2 aria-hidden="true" />{passBooking.facilityName}</span><span><MapPin aria-hidden="true" />Bay {passBooking.bay}</span><span><Clock3 aria-hidden="true" />Today, {passBooking.arrival}</span><span><CarFront aria-hidden="true" />{passBooking.plate}</span></div><button className="driver-confirm-button" type="button" onClick={() => { setPassOpen(false); onNotify("Your parking pass is ready in My bookings."); }}>Done <Check aria-hidden="true" /></button></div> : null}
        </DialogContent>
      </Dialog>

      <nav className="driver-mobile-nav" aria-label="Driver pages">
        <button type="button" className={page === "explore" ? "is-active" : ""} onClick={() => setPage("explore")}><Map aria-hidden="true" /><span>Explore</span></button>
        <button type="button" className={page === "bookings" ? "is-active" : ""} onClick={() => setPage("bookings")}><TicketCheck aria-hidden="true" /><span>Bookings</span></button>
        <button type="button" className={page === "payments" ? "is-active" : ""} onClick={() => setPage("payments")}><CreditCard aria-hidden="true" /><span>Payments</span></button>
      </nav>
    </div>
  );
}