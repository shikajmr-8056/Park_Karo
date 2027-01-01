import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  Building2,
  CarFront,
  CheckCircle2,
  Phone,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { DemoPill, ParkKaroLogo } from "@/components/parkkaro/parkkaro-shared";
import { PlanMyParkingFlow } from "@/components/parkkaro/plan-my-parking";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveOwnerProfile } from "@/lib/owner-store";
import type { VehicleCategory } from "@/lib/parking-domain";
import { cn } from "@/lib/utils";

type PublicRole = "seeker" | "owner";
type AuthMode = "signin" | "signup";

export interface RegisteredVehicle {
  category: VehicleCategory;
  plate: string;
  model: string;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { role?: PublicRole; mode?: AuthMode } => ({
    role: search["role"] === "owner" ? "owner" : "seeker",
    mode: search["mode"] === "signup" ? "signup" : "signin",
  }),
  head: () => ({
    meta: [
      { title: "Sign in / Sign up — ParkKaro" },
      { name: "description", content: "Sign in or sign up to ParkKaro as a Seeker or Owner." },
    ],
  }),
  component: PublicAuthPage,
});

function createBlankVehicle(category: VehicleCategory = "four-wheeler"): RegisteredVehicle {
  return {
    category,
    plate: "",
    model: "",
  };
}

function PublicAuthPage() {
  const { role: initialRole, mode: initialMode } = Route.useSearch();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>(initialMode ?? "signup");
  const [role, setRole] = useState<PublicRole>(initialRole ?? "seeker");
  const [step, setStep] = useState<"phone" | "otp" | "vehicles" | "planner">("phone");

  // Keep role and mode synced with URL search params on Back/Forward navigation
  useEffect(() => {
    if (initialMode && initialMode !== mode) {
      setMode(initialMode);
      setStep("phone");
    }
    if (initialRole && initialRole !== role) {
      setRole(initialRole);
      setStep("phone");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, initialRole]);

  const [phone, setPhone] = useState("+91 98765 43210");
  const [otp, setOtp] = useState("");
  const [ownerName, setOwnerName] = useState("");

  // Up to 2 vehicles during Sign Up
  const [vehicles, setVehicles] = useState<RegisteredVehicle[]>([
    createBlankVehicle("four-wheeler"),
  ]);

  const resetFlow = (nextMode: AuthMode, nextRole: PublicRole = role) => {
    setMode(nextMode);
    setRole(nextRole);
    setStep("phone");
    setOtp("");
    void navigate({
      to: "/login",
      search: { role: nextRole, mode: nextMode },
      replace: true,
    });
  };

  const updateVehicle = (idx: number, patch: Partial<RegisteredVehicle>) => {
    setVehicles((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const addSecondVehicle = () => {
    if (vehicles.length >= 2) return;
    const defaultCat: VehicleCategory =
      vehicles[0]?.category === "four-wheeler" ? "two-wheeler" : "four-wheeler";
    setVehicles((prev) => [...prev, createBlankVehicle(defaultCat)]);
  };

  const removeVehicle = (idx: number) => {
    if (vehicles.length <= 1) return;
    setVehicles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSendOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (role === "owner" && mode === "signup" && ownerName.trim().length < 2) {
      toast.error("Please enter your name.");
      return;
    }
    if (phone.trim().length < 8) {
      toast.error("Please enter a valid mobile number.");
      return;
    }
    setOtp("1234");
    toast.success("OTP sent — enter 1234 to continue.");
    setStep("otp");
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.trim() !== "1234") {
      toast.error("Enter OTP 1234.");
      return;
    }

    if (mode === "signup" && role === "seeker") {
      setStep("vehicles");
      return;
    }

    if (mode === "signup" && role === "owner") {
      saveOwnerProfile({ name: ownerName.trim() || "Owner", phone });
      setStep("planner");
      return;
    }

    if (role === "owner") {
      saveOwnerProfile({ name: ownerName.trim() || "Owner", phone });
      toast.success("Welcome back to Owner dashboard.");
      void navigate({ to: "/owner", search: { tab: "dashboard" } });
      return;
    }

    toast.success("Signed in as Seeker.");
    void navigate({ to: "/seeker", search: { tab: "explore" } });
  };

  const handleCompleteSignup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = vehicles.map((v) => ({
      category: v.category,
      plate: v.plate.trim().toUpperCase(),
      model: v.model.trim(),
    }));

    const hasInvalid = cleaned.some((v) => v.plate.length < 4 || v.model.length < 2);
    if (hasInvalid) {
      toast.error("Please enter registration number and model name for each vehicle.");
      return;
    }

    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("pk_seeker_vehicles", JSON.stringify(cleaned));
      window.sessionStorage.setItem(
        "pk_seeker_vehicle",
        JSON.stringify({
          category: cleaned[0]!.category,
          plate: cleaned[0]!.plate,
          model: cleaned[0]!.model,
          phone,
        }),
      );
    }

    toast.success(
      `Registered ${cleaned.length} ${cleaned.length === 1 ? "vehicle" : "vehicles"} — ready to park!`,
    );
    void navigate({ to: "/seeker", search: { tab: "explore" } });
  };

  const handleSocialAuth = (provider: "Google" | "Facebook" | "Apple") => {
    toast.success(`Continuing with ${provider}.`);
    if (mode === "signup" && role === "seeker") {
      setStep("vehicles");
      return;
    }
    if (role === "owner") {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          "pk_owner_profile",
          JSON.stringify({ name: ownerName.trim() || `${provider} Owner`, phone }),
        );
      }
      void navigate({ to: "/owner", search: { tab: "dashboard" } });
      return;
    }
    void navigate({ to: "/seeker", search: { tab: "explore" } });
  };

  const stepIndex = step === "phone" ? 1 : step === "otp" ? 2 : 3;
  const totalSteps =
    mode === "signup" && role === "owner" ? 7 : mode === "signup" && role === "seeker" ? 3 : 2;
  const isOwnerPlannerStep = step === "planner" && mode === "signup" && role === "owner";

  return (
    <div className="pk-hero-atmosphere min-h-screen px-4 py-8 sm:py-12">
      <div className={cn("mx-auto transition-all", isOwnerPlannerStep ? "max-w-4xl" : "max-w-md")}>
        <div className="mb-8 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pk-muted transition hover:text-pk-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
          <Link to="/">
            <ParkKaroLogo size="sm" />
          </Link>
          <span className="w-12" />
        </div>

        <div className="rounded-[2rem] border border-pk-line bg-card/95 p-6 shadow-[0_24px_60px_-30px_oklch(0.24_0.04_180_/_0.22)] backdrop-blur-sm sm:p-8">
          {/* Role Toggle — ONLY Seeker and Owner (hidden inside Steps 3–7 planner) */}
          {!isOwnerPlannerStep && (
            <>
              <div className="grid grid-cols-2 gap-1.5 rounded-full border border-pk-line bg-pk-canvas p-1">
                <button
                  type="button"
                  onClick={() => resetFlow(mode, "seeker")}
                  className={cn(
                    "inline-flex items-center justify-center gap-2 rounded-full py-2.5 text-xs font-semibold transition cursor-pointer",
                    role === "seeker"
                      ? "bg-pk-green-dark text-white shadow-xs"
                      : "text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <CarFront className="h-3.5 w-3.5" />
                  Seeker
                </button>
                <button
                  type="button"
                  onClick={() => resetFlow(mode, "owner")}
                  className={cn(
                    "inline-flex items-center justify-center gap-2 rounded-full py-2.5 text-xs font-semibold transition cursor-pointer",
                    role === "owner"
                      ? "bg-pk-green-dark text-white shadow-xs"
                      : "text-pk-muted hover:text-pk-ink",
                  )}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Owner
                </button>
              </div>

              {/* Step progress indicator */}
              <div className="mt-5 flex items-center gap-2">
                {Array.from({ length: totalSteps }, (_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-1.5 flex-1 rounded-full transition-colors",
                      idx + 1 <= stepIndex ? "bg-pk-green-dark" : "bg-pk-line",
                    )}
                  />
                ))}
              </div>

              <div className="mt-5">
                <h1 className="text-2xl font-bold tracking-[-0.03em] text-pk-ink">
                  {step === "vehicles"
                    ? "Register your vehicle"
                    : step === "otp"
                      ? "Verify OTP"
                      : mode === "signup"
                        ? `Create ${role === "seeker" ? "Seeker" : "Owner"} account`
                        : `Sign in as ${role === "seeker" ? "Seeker" : "Owner"}`}
                </h1>
                <p className="mt-1.5 text-sm text-pk-muted">
                  {step === "phone" && "Enter your mobile number to receive an OTP."}
                  {step === "otp" && `Enter the 4-digit OTP sent to ${phone}.`}
                  {step === "vehicles" && "Add your bike or car details. You can add up to 2."}
                </p>
              </div>
            </>
          )}

          {/* OWNER SIGN-UP STEPS 3–7: PLAN MY PARKING */}
          {isOwnerPlannerStep && (
            <PlanMyParkingFlow
              stepOffset={2}
              totalSteps={7}
              ownerName={ownerName || "Owner"}
              ownerPhone={phone}
              onBackFromStart={() => setStep("otp")}
              onSubmitted={() => {
                saveOwnerProfile({ name: ownerName.trim() || "Owner", phone });
                void navigate({ to: "/owner", search: { tab: "dashboard" } });
              }}
            />
          )}

          {/* STEP 1: PHONE */}
          {step === "phone" && (
            <form onSubmit={handleSendOtp} className="mt-6 space-y-4">
              {role === "owner" && mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="owner-name">Your name</Label>
                  <Input
                    id="owner-name"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Property owner name"
                    className="h-11 rounded-xl"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="login-phone">Mobile number</Label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pk-muted" />
                  <Input
                    id="login-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-11 rounded-xl pl-10"
                    placeholder="+91 98765 43210"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="pk-btn-gradient flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition hover:-translate-y-0.5 cursor-pointer"
              >
                Send OTP
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* STEP 2: OTP */}
          {step === "otp" && (
            <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="login-otp">4-digit OTP</Label>
                <Input
                  id="login-otp"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  maxLength={4}
                  className="h-12 rounded-xl text-center text-lg font-bold tracking-[0.4em]"
                  placeholder="1234"
                  required
                />
              </div>

              <button
                type="submit"
                className="pk-btn-gradient flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition hover:-translate-y-0.5 cursor-pointer"
              >
                {mode === "signup" && role === "seeker"
                  ? "Verify & add vehicle"
                  : mode === "signup" && role === "owner"
                    ? "Verify & plan my parking"
                    : "Verify & continue"}
                <CheckCircle2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setStep("phone")}
                className="w-full text-center text-xs font-medium text-pk-muted hover:text-pk-ink cursor-pointer"
              >
                Change phone number
              </button>
            </form>
          )}

          {/* STEP 3: VEHICLE DETAILS (UP TO 2 VEHICLES) */}
          {step === "vehicles" && (
            <form onSubmit={handleCompleteSignup} className="mt-5 space-y-4">
              {vehicles.map((vehicle, idx) => (
                <div
                  key={idx}
                  className="space-y-3 rounded-2xl border border-pk-line bg-pk-canvas/65 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-pk-ink">Vehicle {idx + 1}</span>
                    {vehicles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeVehicle(idx)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slot-occupied hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>

                  {/* 2W / 4W selection */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateVehicle(idx, { category: "two-wheeler" })}
                      className={cn(
                        "flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer",
                        vehicle.category === "two-wheeler"
                          ? "border-pk-green bg-pk-pale text-pk-green-dark"
                          : "border-pk-line bg-white text-pk-muted hover:border-pk-green/40",
                      )}
                    >
                      <Bike className="h-4 w-4" />
                      Bike
                    </button>
                    <button
                      type="button"
                      onClick={() => updateVehicle(idx, { category: "four-wheeler" })}
                      className={cn(
                        "flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer",
                        vehicle.category === "four-wheeler"
                          ? "border-pk-green bg-pk-pale text-pk-green-dark"
                          : "border-pk-line bg-white text-pk-muted hover:border-pk-green/40",
                      )}
                    >
                      <CarFront className="h-4 w-4" />
                      Car
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`reg-${idx}`} className="text-xs">
                      Registration number
                    </Label>
                    <Input
                      id={`reg-${idx}`}
                      value={vehicle.plate}
                      onChange={(e) =>
                        updateVehicle(idx, { plate: e.target.value.toUpperCase() })
                      }
                      placeholder={vehicle.category === "two-wheeler" ? "KA 05 JH 2290" : "KA 03 MQ 4821"}
                      className="h-10 rounded-xl bg-white font-semibold uppercase tracking-wider"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`model-${idx}`} className="text-xs">
                      Vehicle model (name)
                    </Label>
                    <Input
                      id={`model-${idx}`}
                      value={vehicle.model}
                      onChange={(e) => updateVehicle(idx, { model: e.target.value })}
                      placeholder={
                        vehicle.category === "two-wheeler"
                          ? "e.g. Honda Activa 6G"
                          : "e.g. Hyundai Creta"
                      }
                      className="h-10 rounded-xl bg-white"
                      required
                    />
                  </div>
                </div>
              ))}

              {vehicles.length < 2 ? (
                <button
                  type="button"
                  onClick={addSecondVehicle}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-pk-green/50 bg-white text-xs font-semibold text-pk-green-dark transition hover:bg-pk-pale/50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Add 2nd vehicle (optional)
                </button>
              ) : (
                <p className="text-center text-[11px] font-medium text-pk-muted">
                  Maximum 2 vehicles registered.
                </p>
              )}

              <button
                type="submit"
                className="pk-btn-gradient flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition hover:-translate-y-0.5 cursor-pointer"
              >
                Finish sign up
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* Switch prompt & Social sign-in options on the phone step */}
          {step === "phone" && (
            <div className="mt-6 space-y-5">
              <div className="flex items-center gap-3">
                <span className="h-px flex-1 border-t border-dashed border-pk-line" />
                <span className="text-xs font-medium text-pk-muted">
                  {mode === "signup" ? "Or sign up with" : "Or sign in with"}
                </span>
                <span className="h-px flex-1 border-t border-dashed border-pk-line" />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {/* Google */}
                <button
                  type="button"
                  aria-label="Continue with Google"
                  onClick={() => handleSocialAuth("Google")}
                  className="flex h-12 items-center justify-center rounded-2xl border border-pk-line bg-white shadow-2xs transition hover:border-pk-green/45 hover:bg-pk-canvas/60 cursor-pointer"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                </button>

                {/* Facebook */}
                <button
                  type="button"
                  aria-label="Continue with Facebook"
                  onClick={() => handleSocialAuth("Facebook")}
                  className="flex h-12 items-center justify-center rounded-2xl border border-pk-line bg-white shadow-2xs transition hover:border-pk-green/45 hover:bg-pk-canvas/60 cursor-pointer"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#1877F2"
                      d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073c0 6.026 4.388 11.02 10.125 11.927v-8.437H7.078v-3.49h3.047V9.413c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.514c-1.491 0-1.956.93-1.956 1.886v2.265h3.328l-.532 3.49h-2.796v8.437C19.612 23.093 24 18.099 24 12.073Z"
                    />
                  </svg>
                </button>

                {/* Apple */}
                <button
                  type="button"
                  aria-label="Continue with Apple"
                  onClick={() => handleSocialAuth("Apple")}
                  className="flex h-12 items-center justify-center rounded-2xl border border-pk-line bg-white shadow-2xs transition hover:border-pk-green/45 hover:bg-pk-canvas/60 cursor-pointer"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#111827"
                      d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z"
                    />
                  </svg>
                </button>
              </div>

              <p className="text-center text-xs text-pk-muted">
                {mode === "signup" ? (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => resetFlow("signin")}
                      className="font-semibold text-pk-green-dark underline underline-offset-4 hover:text-pk-green cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                ) : (
                  <>
                    Don&apos;t have an account?{" "}
                    <button
                      type="button"
                      onClick={() => resetFlow("signup")}
                      className="font-semibold text-pk-green-dark underline underline-offset-4 hover:text-pk-green cursor-pointer"
                    >
                      Sign up
                    </button>
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
