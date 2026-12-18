"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Lock,
  Mail,
  User,
  AlertCircle,
  ShieldCheck,
  Eye,
  EyeOff,
  Warehouse,
  Layers,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Snowflake,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { LayoutBuilder } from "@/components/layout-builder";
import { FloorPlan } from "@/components/floor-plan";
import {
  countLayoutBins,
  isStorage,
  layoutProblem,
  type WarehouseLayout,
} from "@/lib/warehouse-layout";

type Step = 1 | 2 | 3 | 4;

/** Wizard progress kept per tab so a page reload does not restart at step 1. No passwords. */
const DRAFT_KEY = "inventrix-onboarding-draft";

const STEP_META: Array<{ step: Step; title: string; subtitle: string }> = [
  { step: 1, title: "Create Account", subtitle: "Basic administrator credentials" },
  { step: 2, title: "Warehouse Size", subtitle: "Facility dimensions & identity" },
  { step: 3, title: "Racks, Shelves & Fridges", subtitle: "Storage topology & zones" },
  { step: 4, title: "Review & Provision", subtitle: "Confirm your warehouse setup" },
];

export default function RegisterWizardPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [needsBootstrap, setNeedsBootstrap] = useState<boolean | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Step 1: Account
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Step 2: Warehouse size & basics
  const [warehouseName, setWarehouseName] = useState("");
  const [warehouseCode, setWarehouseCode] = useState("WH-01");
  const [address, setAddress] = useState("");
  const [sizeTier, setSizeTier] = useState<"SMALL" | "MEDIUM" | "LARGE">("MEDIUM");
  const [areaSqFt, setAreaSqFt] = useState("10000");

  // Step 3: Racks, shelves, bins, fridges & special zones
  const [rackCount, setRackCount] = useState("4");
  const [shelvesPerRack, setShelvesPerRack] = useState("4");
  const [binsPerShelf, setBinsPerShelf] = useState("3");
  const [defaultBinCapacity, setDefaultBinCapacity] = useState("100");
  const [hasColdStorage, setHasColdStorage] = useState(false);
  const [fridgeCount, setFridgeCount] = useState("2");
  const [fridgeCapacity, setFridgeCapacity] = useState("50");
  const [hasHazmatZone, setHasHazmatZone] = useState(false);
  const [hasHighValueZone, setHasHighValueZone] = useState(false);
  const [mode, setMode] = useState<"MANUAL" | "MAP">("MANUAL");
  const [layout, setLayout] = useState<WarehouseLayout>({ aspect: 1.5, elements: [] });
  const useMap = mode === "MAP";

  useEffect(() => {
    const saved = sessionStorage.getItem(DRAFT_KEY);
    if (!saved) return;
    const draft = JSON.parse(saved);
    // Resume only for the account that started this draft and is still signed in.
    apiFetch<{ user: { email: string } }>("/api/auth/me")
      .then(({ user }) => {
        if (user.email !== draft.email) return;
        setEmail(draft.email);
        setWarehouseName(draft.warehouseName);
        setWarehouseCode(draft.warehouseCode);
        setAddress(draft.address);
        setSizeTier(draft.sizeTier);
        setAreaSqFt(draft.areaSqFt);
        setRackCount(draft.rackCount);
        setShelvesPerRack(draft.shelvesPerRack);
        setBinsPerShelf(draft.binsPerShelf);
        setDefaultBinCapacity(draft.defaultBinCapacity);
        setHasColdStorage(draft.hasColdStorage);
        setFridgeCount(draft.fridgeCount);
        setFridgeCapacity(draft.fridgeCapacity);
        setHasHazmatZone(draft.hasHazmatZone);
        setHasHighValueZone(draft.hasHighValueZone);
        setMode(draft.mode);
        setLayout(draft.layout);
        setStep(draft.step);
      })
      .catch(() => sessionStorage.removeItem(DRAFT_KEY));
  }, []);

  useEffect(() => {
    if (step === 1) return;
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        step,
        email: email.trim().toLowerCase(),
        warehouseName,
        warehouseCode,
        address,
        sizeTier,
        areaSqFt,
        rackCount,
        shelvesPerRack,
        binsPerShelf,
        defaultBinCapacity,
        hasColdStorage,
        fridgeCount,
        fridgeCapacity,
        hasHazmatZone,
        hasHighValueZone,
        mode,
        layout,
      })
    );
  }, [
    step,
    email,
    warehouseName,
    warehouseCode,
    address,
    sizeTier,
    areaSqFt,
    rackCount,
    shelvesPerRack,
    binsPerShelf,
    defaultBinCapacity,
    hasColdStorage,
    fridgeCount,
    fridgeCapacity,
    hasHazmatZone,
    hasHighValueZone,
    mode,
    layout,
  ]);

  useEffect(() => {
    apiFetch<{ needsBootstrap: boolean }>("/api/auth/bootstrap-status")
      .then((res) => setNeedsBootstrap(res.needsBootstrap))
      .catch(() => setNeedsBootstrap(false));
  }, []);

  function applySizePreset(tier: "SMALL" | "MEDIUM" | "LARGE") {
    setSizeTier(tier);
    if (tier === "SMALL") {
      setAreaSqFt("3500");
      setRackCount("2");
      setShelvesPerRack("3");
      setBinsPerShelf("2");
    } else if (tier === "MEDIUM") {
      setAreaSqFt("12000");
      setRackCount("4");
      setShelvesPerRack("4");
      setBinsPerShelf("3");
    } else {
      setAreaSqFt("35000");
      setRackCount("8");
      setShelvesPerRack("5");
      setBinsPerShelf("4");
    }
  }

  async function handleStep1Submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (name.trim().length < 2) {
      setServerError("Full name must be at least 2 characters.");
      return;
    }
    if (password.length < 8) {
      setServerError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setServerError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      await apiFetch<{ isBootstrap: boolean }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      });
      setStep(2);
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : "Registration failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleStep2Submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (warehouseName.trim().length < 2 || warehouseCode.trim().length < 2) {
      setServerError("Enter a valid warehouse name and code.");
      return;
    }
    setStep(3);
  }

  function handleStep3Submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (useMap) {
      const problem = layoutProblem(layout);
      if (problem) {
        setServerError(problem);
        return;
      }
    } else if (Number(rackCount) < 1 || Number(shelvesPerRack) < 1 || Number(binsPerShelf) < 1) {
      setServerError("Racks, shelves, and bins must each be at least 1.");
      return;
    }
    setStep(4);
  }

  async function handleFinishOnboarding() {
    setServerError(null);
    setIsSubmitting(true);
    try {
      await apiFetch("/api/onboarding/warehouse", {
        method: "POST",
        body: JSON.stringify({
          warehouseCode: warehouseCode.trim().toUpperCase(),
          warehouseName: warehouseName.trim(),
          address: address.trim() || undefined,
          areaSqFt: areaSqFt ? Number(areaSqFt) : undefined,
          defaultBinCapacity: Number(defaultBinCapacity),
          fridgeCapacity: Number(fridgeCapacity),
          ...(useMap
            ? { layout }
            : {
                rackCount: Number(rackCount),
                shelvesPerRack: Number(shelvesPerRack),
                binsPerShelf: Number(binsPerShelf),
                hasColdStorage,
                fridgeCount: hasColdStorage ? Number(fridgeCount) : 0,
                hasHazmatZone,
                hasHighValueZone,
              }),
        }),
      });
      sessionStorage.removeItem(DRAFT_KEY);
      router.push("/warehouses");
      router.refresh();
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : "Failed to provision warehouse"
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const stdBinsTotal = Math.min(
    500,
    Math.max(0, Number(rackCount) * Number(shelvesPerRack) * Number(binsPerShelf))
  );
  const fridgeTotal = hasColdStorage ? Math.max(0, Number(fridgeCount)) : 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <div
        className={`w-full space-y-6 ${useMap && step >= 3 ? "max-w-3xl" : "max-w-lg"}`}
      >
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Boxes className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">INVENTRIX</h1>
          <p className="mt-1 text-xs text-slate-500">Workspace & Warehouse Setup</p>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-4 gap-2">
          {STEP_META.map((item) => {
            const active = step === item.step;
            const done = step > item.step;
            return (
              <div
                key={item.step}
                className={`rounded-md border px-2.5 py-2 text-center transition-colors ${
                  active
                    ? "border-primary bg-primary/5"
                    : done
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-slate-200 bg-white"
                }`}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Step {item.step}
                </div>
                <div className="truncate text-xs font-medium text-slate-900">{item.title}</div>
              </div>
            );
          })}
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">{STEP_META[step - 1]?.title}</CardTitle>
              {step === 1 && needsBootstrap && (
                <Badge variant="default" className="gap-1">
                  <ShieldCheck className="h-3 w-3" />
                  Admin Setup
                </Badge>
              )}
              {step > 1 && (
                <Badge variant="outline">Step {step} of 4</Badge>
              )}
            </div>
            <CardDescription>{STEP_META[step - 1]?.subtitle}</CardDescription>
          </CardHeader>

          <CardContent>
            <>
              {serverError && (
                  <div className="mb-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{serverError}</span>
                  </div>
                )}

                {step === 1 && (
                  <form onSubmit={handleStep1Submit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700" htmlFor="name">
                        Full Name
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                          id="name"
                          placeholder="Alex Rivera"
                          className="pl-9"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700" htmlFor="email">
                        Work Email
                      </label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                          id="email"
                          type="email"
                          placeholder="admin@company.com"
                          className="pl-9"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700" htmlFor="password">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          placeholder="Minimum 8 characters"
                          className="pl-9 pr-9"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          minLength={8}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700" htmlFor="confirm">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                          id="confirm"
                          type={showPassword ? "text" : "password"}
                          placeholder="Re-enter password"
                          className="pl-9"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          minLength={8}
                          required
                        />
                      </div>
                    </div>

                    <Button type="submit" className="w-full" disabled={isSubmitting}>
                      {isSubmitting ? "Creating account..." : "Continue to Warehouse Setup"}
                      <ArrowRight className="h-4 w-4" />
                    </Button>

                    <div className="text-center text-xs text-slate-500">
                      Already have an account?{" "}
                      <Link href="/login" className="font-medium text-primary hover:underline">
                        Sign in
                      </Link>
                    </div>
                  </form>
                )}

                {step === 2 && (
                  <form onSubmit={handleStep2Submit} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="text-xs font-medium text-slate-700">
                          Warehouse Name
                        </label>
                        <Input
                          placeholder="Central Fulfillment Hub"
                          value={warehouseName}
                          onChange={(e) => setWarehouseName(e.target.value)}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Facility Code
                        </label>
                        <Input
                          placeholder="WH-01"
                          value={warehouseCode}
                          onChange={(e) => setWarehouseCode(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Location / Address (optional)
                      </label>
                      <Input
                        placeholder="Plot 42, Industrial Park, Sector 5"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-medium text-slate-700">
                        How big is your warehouse?
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: "SMALL", label: "Small", desc: "< 5,000 sq ft" },
                            { id: "MEDIUM", label: "Medium", desc: "5k–25k sq ft" },
                            { id: "LARGE", label: "Large", desc: "25,000+ sq ft" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => applySizePreset(opt.id)}
                            className={`rounded-md border p-2.5 text-left transition-colors ${
                              sizeTier === opt.id
                                ? "border-primary bg-primary/5"
                                : "border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <div className="text-xs font-semibold text-slate-900">{opt.label}</div>
                            <div className="text-[11px] text-slate-500">{opt.desc}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Approximate Floor Area (sq ft)
                      </label>
                      <Input
                        type="number"
                        min={100}
                        value={areaSqFt}
                        onChange={(e) => setAreaSqFt(e.target.value)}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <Link href="/" className="text-xs text-slate-500 hover:underline">
                        Skip setup for now
                      </Link>
                      <Button type="submit">
                        Next: Storage Layout
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </form>
                )}

                {step === 3 && (
                  <form onSubmit={handleStep3Submit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "MANUAL", label: "Enter counts", desc: "Type racks and shelves" },
                          { id: "MAP", label: "Photo / Blueprint", desc: "Auto-generate a 2D map" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setMode(opt.id);
                            setServerError(null);
                          }}
                          aria-pressed={mode === opt.id}
                          className={`rounded-md border p-2.5 text-left transition-colors ${
                            mode === opt.id
                              ? "border-primary bg-primary/5"
                              : "border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900">{opt.label}</div>
                          <div className="text-[11px] text-slate-500">{opt.desc}</div>
                        </button>
                      ))}
                    </div>

                    {useMap && (
                      <>
                        <LayoutBuilder layout={layout} onChange={setLayout} />
                        <div className="grid grid-cols-2 gap-3">
                          <label className="space-y-1 text-[11px] text-slate-600">
                            Capacity per rack bin (units)
                            <Input
                              type="number"
                              min={1}
                              value={defaultBinCapacity}
                              onChange={(e) => setDefaultBinCapacity(e.target.value)}
                              required
                            />
                          </label>
                          <label className="space-y-1 text-[11px] text-slate-600">
                            Capacity per fridge bin
                            <Input
                              type="number"
                              min={1}
                              value={fridgeCapacity}
                              onChange={(e) => setFridgeCapacity(e.target.value)}
                              required
                            />
                          </label>
                        </div>
                      </>
                    )}

                    <div className={useMap ? "hidden" : "grid grid-cols-2 gap-3"}>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Number of Racks
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={50}
                          value={rackCount}
                          onChange={(e) => setRackCount(e.target.value)}
                          required={!useMap}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Shelves per Rack
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={20}
                          value={shelvesPerRack}
                          onChange={(e) => setShelvesPerRack(e.target.value)}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Bins per Shelf
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={20}
                          value={binsPerShelf}
                          onChange={(e) => setBinsPerShelf(e.target.value)}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Default Bin Capacity (units)
                        </label>
                        <Input
                          type="number"
                          min={1}
                          value={defaultBinCapacity}
                          onChange={(e) => setDefaultBinCapacity(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div
                      className={
                        useMap ? "hidden" : "space-y-2.5 rounded-md border bg-slate-50/70 p-3"
                      }
                    >
                      <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-800">
                        <span className="flex items-center gap-2">
                          <Snowflake className="h-4 w-4 text-primary" />
                          Do you have Cold Storage / Fridges?
                        </span>
                        <input
                          type="checkbox"
                          checked={hasColdStorage}
                          onChange={(e) => setHasColdStorage(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </label>

                      {hasColdStorage && (
                        <div className="grid grid-cols-2 gap-3 pt-2">
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-600">Number of Fridges</label>
                            <Input
                              type="number"
                              min={1}
                              max={50}
                              value={fridgeCount}
                              onChange={(e) => setFridgeCount(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-600">
                              Capacity per Fridge
                            </label>
                            <Input
                              type="number"
                              min={1}
                              value={fridgeCapacity}
                              onChange={(e) => setFridgeCapacity(e.target.value)}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className={useMap ? "hidden" : "grid grid-cols-2 gap-3"}>
                      <label className="flex cursor-pointer items-center justify-between rounded-md border p-2.5 text-xs">
                        <span>Hazmat Zone</span>
                        <input
                          type="checkbox"
                          checked={hasHazmatZone}
                          onChange={(e) => setHasHazmatZone(e.target.checked)}
                          className="h-4 w-4"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center justify-between rounded-md border p-2.5 text-xs">
                        <span>High-Value Zone</span>
                        <input
                          type="checkbox"
                          checked={hasHighValueZone}
                          onChange={(e) => setHasHighValueZone(e.target.checked)}
                          className="h-4 w-4"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <Button type="button" variant="outline" onClick={() => setStep(2)}>
                        <ArrowLeft className="h-4 w-4" />
                        Back
                      </Button>
                      <Button type="submit">
                        Review Setup
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </form>
                )}

                {step === 4 && (
                  <div className="space-y-4">
                    <div className="space-y-2.5 rounded-md border bg-slate-50 p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-500">
                          <Warehouse className="h-3.5 w-3.5" />
                          Warehouse
                        </span>
                        <span className="font-semibold text-slate-900">
                          {warehouseName} ({warehouseCode.toUpperCase()})
                        </span>
                      </div>
                      {useMap ? (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">From 2D map</span>
                            <span className="font-semibold tabular-nums text-slate-900">
                              {layout.elements.filter((e) => isStorage(e.type)).length} storage
                              units, {countLayoutBins(layout)} bins
                            </span>
                          </div>
                          <FloorPlan layout={layout} />
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-slate-500">
                              <Layers className="h-3.5 w-3.5" />
                              Standard Storage Bins
                            </span>
                            <span className="font-semibold tabular-nums text-slate-900">
                              {stdBinsTotal} bins ({rackCount} racks × {shelvesPerRack} shelves ×{" "}
                              {binsPerShelf} bins)
                            </span>
                          </div>
                          {hasColdStorage && (
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1.5 text-slate-500">
                                <Snowflake className="h-3.5 w-3.5" />
                                Cold Storage / Fridges
                              </span>
                              <span className="font-semibold tabular-nums text-slate-900">
                                {fridgeTotal} units ({fridgeCapacity} cap each)
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Additional Zones</span>
                            <span className="font-medium text-slate-800">
                              {[
                                hasHazmatZone ? "Hazmat" : null,
                                hasHighValueZone ? "High-Value" : null,
                              ]
                                .filter(Boolean)
                                .join(", ") || "None"}
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <Button type="button" variant="outline" onClick={() => setStep(3)}>
                        <ArrowLeft className="h-4 w-4" />
                        Back
                      </Button>
                      <Button onClick={handleFinishOnboarding} disabled={isSubmitting}>
                        <CheckCircle2 className="h-4 w-4" />
                        {isSubmitting ? "Provisioning..." : "Provision Warehouse & Launch"}
                      </Button>
                    </div>
                  </div>
                )}
              </>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
