import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { HeroParkingScene } from "@/components/parkkaro/hero-parking-scene";
import { BrandFooter, ParkKaroLogo } from "@/components/parkkaro/parkkaro-shared";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ParkKaro — Spot dhoondo, ParkKaro." },
      {
        name: "description",
        content: "Find parking near you, book your spot and walk in with a QR code.",
      },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="flex min-h-svh flex-col bg-background text-pk-ink overflow-x-clip">
      {/* Minimal Header */}
      <header className="shrink-0 border-b border-pk-line/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pk-green-dark focus-visible:ring-offset-2"
          >
            <ParkKaroLogo size="md" />
          </Link>

          <Link
            to="/login"
            search={{ role: "seeker", mode: "signin" }}
            className="inline-flex items-center gap-1.5 rounded-full border border-pk-line bg-pk-pale/80 px-4 py-2 text-sm font-semibold text-pk-green-dark transition hover:-translate-y-0.5 hover:bg-pk-pale focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pk-green-dark focus-visible:ring-offset-2"
          >
            Sign in
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Two-column Hero — fits one screen on mobile and desktop (1280x720, 1366x768, 1920x1080) */}
      <main className="pk-hero-atmosphere flex flex-1 items-center overflow-x-clip">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-[0.82fr_1.18fr] lg:gap-8 lg:px-8 lg:py-4 xl:gap-10">
          <div className="order-2 min-w-0 text-left lg:order-1">
            <h1 className="pk-fade-up text-[2.25rem] font-bold leading-[1.06] tracking-[-0.04em] text-pk-ink sm:text-[3.3rem] lg:text-[3.75rem] xl:text-[4.25rem]">
              Spot dhoondo,
              <span className="mt-1 block italic font-semibold text-pk-green-dark">
                ParkKaro.
              </span>
            </h1>

            <p className="pk-fade-up-delay mt-3 max-w-md text-[0.95rem] leading-relaxed text-[#425954] sm:mt-4 sm:text-lg">
              Find parking near you, book your spot and walk in with a QR code.
            </p>

            <div className="pk-fade-up-delay-2 mt-5 flex flex-col gap-2.5 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Link
                to="/login"
                search={{ role: "seeker", mode: "signup" }}
                className="pk-btn-gradient inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-7 text-sm font-semibold text-white transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pk-green-dark focus-visible:ring-offset-2 sm:w-auto"
              >
                Find parking
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                to="/login"
                search={{ role: "owner", mode: "signup" }}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-pk-green-dark/35 bg-white/85 px-7 text-sm font-semibold text-pk-green-dark transition hover:-translate-y-0.5 hover:border-pk-green-dark hover:bg-pk-pale/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pk-green-dark focus-visible:ring-offset-2 sm:w-auto"
              >
                List your space
              </Link>
            </div>
          </div>

          <div className="order-1 mx-auto w-full min-w-0 max-w-[330px] sm:max-w-[460px] lg:order-2 lg:mx-0 lg:max-w-[min(720px,calc((100svh-176px)*1.55))] lg:justify-self-end">
            <HeroParkingScene />
          </div>
        </div>
      </main>

      {/* Minimal Footer — no tagline */}
      <BrandFooter />
    </div>
  );
}
