import { Link } from "@tanstack/react-router";
import { Bike, CarFront, Map as MapIcon, QrCode, Radar, Receipt, User } from "lucide-react";

import { DemoPill, ParkKaroLogo } from "@/components/parkkaro/parkkaro-shared";
import type { VehicleCategory } from "@/lib/parking-domain";
import { cn } from "@/lib/utils";

export type SeekerNavActive = "explore" | "pass" | "history" | "radar" | "profile";

interface SeekerHeaderProps {
  active: SeekerNavActive;
  vehicle: VehicleCategory;
  plate: string;
  onChangeVehicle: (vehicle: VehicleCategory) => void;
  onClickPlate?: () => void;
  onSelectSeekerTab?: (tab: "explore" | "pass" | "history" | "profile") => void;
}

export function SeekerHeader({
  active,
  vehicle,
  plate,
  onChangeVehicle,
  onClickPlate,
  onSelectSeekerTab,
}: SeekerHeaderProps) {
  const tabClass = (isActive: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
      isActive ? "bg-pk-green-dark text-white" : "text-pk-muted hover:text-pk-ink",
    );

  return (
    <header className="sticky top-0 z-40 w-full border-b border-pk-line bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:gap-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label="ParkKaro home">
            <ParkKaroLogo size="sm" />
          </Link>
          <DemoPill label="Seeker" className="hidden sm:inline-flex" />
        </div>

        <nav className="hidden items-center gap-1 rounded-full border border-pk-line bg-pk-canvas p-1 md:flex">
          {onSelectSeekerTab ? (
            <>
              <button
                type="button"
                onClick={() => onSelectSeekerTab("explore")}
                className={tabClass(active === "explore")}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Find parking
              </button>
              <button
                type="button"
                onClick={() => onSelectSeekerTab("pass")}
                className={tabClass(active === "pass")}
              >
                <QrCode className="h-3.5 w-3.5" />
                Active pass
              </button>
              <button
                type="button"
                onClick={() => onSelectSeekerTab("history")}
                className={tabClass(active === "history")}
              >
                <Receipt className="h-3.5 w-3.5" />
                History &amp; receipts
              </button>
            </>
          ) : (
            <>
              <Link
                to="/seeker"
                search={{ tab: "explore" }}
                className={tabClass(active === "explore")}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Find parking
              </Link>
              <Link
                to="/seeker"
                search={{ tab: "pass" }}
                className={tabClass(active === "pass")}
              >
                <QrCode className="h-3.5 w-3.5" />
                Active pass
              </Link>
              <Link
                to="/seeker"
                search={{ tab: "history" }}
                className={tabClass(active === "history")}
              >
                <Receipt className="h-3.5 w-3.5" />
                History &amp; receipts
              </Link>
            </>
          )}
          <Link to="/radar" className={tabClass(active === "radar")}>
            <Radar className="h-3.5 w-3.5" />
            Spot Radar
          </Link>
          {onSelectSeekerTab ? (
            <button
              type="button"
              onClick={() => onSelectSeekerTab("profile")}
              className={tabClass(active === "profile")}
            >
              <User className="h-3.5 w-3.5" />
              Profile
            </button>
          ) : (
            <Link
              to="/seeker"
              search={{ tab: "profile" }}
              className={tabClass(active === "profile")}
            >
              <User className="h-3.5 w-3.5" />
              Profile
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-pk-line bg-pk-canvas p-0.5 sm:p-1">
            <button
              type="button"
              aria-label="Bike"
              onClick={() => onChangeVehicle("two-wheeler")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition sm:gap-1.5 sm:px-3 sm:py-1 cursor-pointer",
                vehicle === "two-wheeler"
                  ? "bg-pk-green-dark text-white"
                  : "text-pk-muted hover:text-pk-ink",
              )}
            >
              <Bike className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Bike</span>
            </button>
            <button
              type="button"
              aria-label="Car"
              onClick={() => onChangeVehicle("four-wheeler")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition sm:gap-1.5 sm:px-3 sm:py-1 cursor-pointer",
                vehicle === "four-wheeler"
                  ? "bg-pk-green-dark text-white"
                  : "text-pk-muted hover:text-pk-ink",
              )}
            >
              <CarFront className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Car</span>
            </button>
          </div>

          {onClickPlate ? (
            <button
              type="button"
              onClick={onClickPlate}
              className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-pk-pale/55 px-2.5 py-1.5 text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale sm:px-3 cursor-pointer"
            >
              <span className="hidden sm:inline">{plate}</span>
              <span className="sm:hidden">{plate.split(" ").slice(-1)[0] || plate}</span>
            </button>
          ) : (
            <Link
              to="/seeker"
              search={{ tab: "explore" }}
              className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-pk-pale/55 px-2.5 py-1.5 text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale sm:px-3"
            >
              <span className="hidden sm:inline">{plate}</span>
              <span className="sm:hidden">{plate.split(" ").slice(-1)[0] || plate}</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function SeekerMobileNav({
  active,
  onSelectSeekerTab,
}: {
  active: SeekerNavActive;
  onSelectSeekerTab?: (tab: "explore" | "pass" | "history" | "profile") => void;
}) {
  const itemCls = (isActive: boolean) =>
    cn(
      "flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10.5px] font-semibold transition cursor-pointer",
      isActive ? "text-pk-green-dark" : "text-pk-muted",
    );

  const centerBtnCls = (isActive: boolean) =>
    cn(
      "grid h-14 w-14 place-items-center rounded-full text-white shadow-[0_8px_20px_-4px_rgba(21,70,59,0.48)] ring-4 ring-white transition active:scale-95 cursor-pointer",
      isActive
        ? "bg-pk-green-dark scale-[1.03]"
        : "bg-gradient-to-br from-[#2f7d69] to-[#15463b]",
    );

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-pk-line bg-white/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-end px-1 pt-1">
        {/* 1. Explore */}
        {onSelectSeekerTab ? (
          <button
            type="button"
            onClick={() => onSelectSeekerTab("explore")}
            className={itemCls(active === "explore")}
          >
            <MapIcon className={cn("h-5 w-5", active === "explore" && "stroke-[2.4]")} />
            <span>Explore</span>
          </button>
        ) : (
          <Link to="/seeker" search={{ tab: "explore" }} className={itemCls(active === "explore")}>
            <MapIcon className={cn("h-5 w-5", active === "explore" && "stroke-[2.4]")} />
            <span>Explore</span>
          </Link>
        )}

        {/* 2. Radar */}
        <Link to="/radar" className={itemCls(active === "radar")}>
          <Radar className={cn("h-5 w-5", active === "radar" && "stroke-[2.4]")} />
          <span>Radar</span>
        </Link>

        {/* 3. CENTER raised QR Pass button */}
        <div className="flex flex-col items-center -mt-6">
          {onSelectSeekerTab ? (
            <button
              type="button"
              aria-label="QR Pass"
              onClick={() => onSelectSeekerTab("pass")}
              className={centerBtnCls(active === "pass")}
            >
              <QrCode className="h-6 w-6" />
            </button>
          ) : (
            <Link
              to="/seeker"
              search={{ tab: "pass" }}
              aria-label="QR Pass"
              className={centerBtnCls(active === "pass")}
            >
              <QrCode className="h-6 w-6" />
            </Link>
          )}
        </div>

        {/* 4. Receipts */}
        {onSelectSeekerTab ? (
          <button
            type="button"
            onClick={() => onSelectSeekerTab("history")}
            className={itemCls(active === "history")}
          >
            <Receipt className={cn("h-5 w-5", active === "history" && "stroke-[2.4]")} />
            <span>Receipts</span>
          </button>
        ) : (
          <Link to="/seeker" search={{ tab: "history" }} className={itemCls(active === "history")}>
            <Receipt className={cn("h-5 w-5", active === "history" && "stroke-[2.4]")} />
            <span>Receipts</span>
          </Link>
        )}

        {/* 5. Profile */}
        {onSelectSeekerTab ? (
          <button
            type="button"
            onClick={() => onSelectSeekerTab("profile")}
            className={itemCls(active === "profile")}
          >
            <User className={cn("h-5 w-5", active === "profile" && "stroke-[2.4]")} />
            <span>Profile</span>
          </button>
        ) : (
          <Link to="/seeker" search={{ tab: "profile" }} className={itemCls(active === "profile")}>
            <User className={cn("h-5 w-5", active === "profile" && "stroke-[2.4]")} />
            <span>Profile</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
