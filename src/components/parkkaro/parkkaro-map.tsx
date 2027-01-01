import { lazy, Suspense, useEffect, useState } from "react";
import type { MapCenterLocation, ParkKaroMapProps } from "./parkkaro-map-inner";
import { cn } from "@/lib/utils";

export type { MapCenterLocation, ParkKaroMapProps };

const ParkKaroMapInner = lazy(() => import("./parkkaro-map-inner"));

export function ParkKaroMap({ className, ...props }: ParkKaroMapProps) {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  return (
    <div className={cn("relative isolate h-full w-full overflow-hidden bg-pk-canvas", className)}>
      {isClient ? (
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-pk-canvas text-xs font-medium text-pk-muted">
              Loading map...
            </div>
          }
        >
          <ParkKaroMapInner {...props} />
        </Suspense>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-pk-canvas text-xs font-medium text-pk-muted">
          Loading map...
        </div>
      )}
    </div>
  );
}
