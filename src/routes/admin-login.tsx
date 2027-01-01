import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { DemoPill, ParkKaroLogo } from "@/components/parkkaro/parkkaro-shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/admin-login")({
  head: () => ({
    meta: [{ title: "Admin Login — ParkKaro" }],
  }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("ops@parkkaro.in");
  const [passcode, setPasscode] = useState("••••••••");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !passcode.trim()) {
      toast.error("Enter your admin credentials.");
      return;
    }
    toast.success("Signed in to Admin Console.");
    void navigate({ to: "/admin", search: { tab: "analytics" } });
  };

  return (
    <div className="pk-hero-atmosphere min-h-screen px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-md">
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
          <DemoPill label="Admin" />
        </div>

        <div className="rounded-[2rem] border border-pk-line bg-card/95 p-6 shadow-[0_24px_60px_-30px_oklch(0.24_0.04_180_/_0.22)] backdrop-blur-sm sm:p-8">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-pk-pale text-pk-green-dark">
            <Lock className="h-5 w-5" />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-[-0.03em] text-pk-ink">
            Admin sign in
          </h1>
          <p className="mt-1.5 text-sm text-pk-muted">
            Approve parking places, handle issues, and check devices.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">Work email</Label>
              <Input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 rounded-xl bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="admin-pass">Access code</Label>
              <Input
                id="admin-pass"
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="h-11 rounded-xl bg-white"
              />
            </div>

            <button
              type="submit"
              className="pk-btn-gradient mt-2 h-11 w-full rounded-full text-sm font-semibold text-white transition hover:-translate-y-0.5 cursor-pointer"
            >
              Sign in to Admin Console
            </button>
          </form>

          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-pk-line bg-pk-canvas/70 p-3 text-[11px] text-pk-muted">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-pk-green-dark" />
            Protected access for ParkKaro admins only.
          </div>
        </div>
      </div>
    </div>
  );
}
