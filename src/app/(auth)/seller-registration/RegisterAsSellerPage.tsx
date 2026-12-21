"use client";

import { useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { CheckCircle2, ArrowRight, Store } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useLangStore } from "@/stores/langStore";
import { AUTH_QUERY_KEY, fetchCurrentUser, useAuth } from "@/hooks/useAuth";
import {
  AddPickupWindowInput,
  RegisterAsSellerInput,
  RegisterAsSellerSchema,
} from "@/schemas";

export const STATES = [
  "Andaman and Nicobar",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli",
  "Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

const BUSINESS_TYPES = [
  { value: "INDIVIDUAL", hi: "व्यक्तिगत", en: "Individual" },
  { value: "PROPRIETORSHIP", hi: "एकल स्वामित्व", en: "Proprietorship" },
  { value: "PARTNERSHIP", hi: "साझेदारी", en: "Partnership" },
  { value: "PVT_LTD", hi: "प्राइवेट लिमिटेड", en: "Pvt. Limited" },
] as const;

const DAYS = [
  { value: "MON", hi: "सोम", en: "Mon" },
  { value: "TUE", hi: "मंगल", en: "Tue" },
  { value: "WED", hi: "बुध", en: "Wed" },
  { value: "THU", hi: "गुरु", en: "Thu" },
  { value: "FRI", hi: "शुक्र", en: "Fri" },
  { value: "SAT", hi: "शनि", en: "Sat" },
  { value: "SUN", hi: "रवि", en: "Sun" },
] as const;

type DayValue = (typeof DAYS)[number]["value"];

interface PickupWindowDraft {
  labelHi: string;
  labelEn: string;
  startTime: string;
  endTime: string;
  daysActive: DayValue[];
}

const DEFAULT_WINDOWS: PickupWindowDraft[] = [
  {
    labelHi: "सुबह",
    labelEn: "Morning",
    startTime: "08:00",
    endTime: "12:00",
    daysActive: ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
  },
  {
    labelHi: "दोपहर",
    labelEn: "Afternoon",
    startTime: "12:00",
    endTime: "16:00",
    daysActive: ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
  },
  {
    labelHi: "शाम",
    labelEn: "Evening",
    startTime: "16:00",
    endTime: "20:00",
    daysActive: ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
  },
];

function FieldHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1 leading-snug">
      {children}
    </p>
  );
}

function StepIndicator({
  current,
  labels,
}: {
  current: number;
  labels: string[];
}) {
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between max-w-2xl mx-auto">
        {labels.map((label, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <div key={label} className="flex items-center flex-1 last:flex-none">
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all ${
                    done
                      ? "bg-kridha-primary border-kridha-primary text-white"
                      : active
                        ? "border-kridha-primary text-kridha-primary bg-kridha-secondary dark:bg-kridha-primary/20"
                        : "border-border-DEFAULT dark:border-border-dark text-muted-DEFAULT dark:text-muted-dark"
                  }`}
                >
                  {done ? (
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={3}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </div>
                <span
                  className={`text-[10px] sm:text-xs text-center leading-tight max-w-[68px] sm:max-w-none ${
                    active
                      ? "text-kridha-primary font-semibold"
                      : "text-muted-DEFAULT dark:text-muted-dark"
                  }`}
                >
                  {label}
                </span>
              </div>
              {i < labels.length - 1 && (
                <div
                  className={`h-0.5 flex-1 mx-2 sm:mx-4 -mt-5 transition-colors ${
                    done
                      ? "bg-kridha-primary"
                      : "bg-border-DEFAULT dark:bg-border-dark"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
}: {
  label: string;
  value: string | undefined;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-muted-DEFAULT dark:text-muted-dark flex-shrink-0 min-w-24 text-xs sm:text-label-sm">
        {label}
      </span>
      <span className="text-[var(--color-text)] text-right font-medium break-all text-xs sm:text-label-sm">
        {value || "—"}
      </span>
    </div>
  );
}

function PickupWindowEditor({
  windows,
  onChange,
  lang,
}: {
  windows: PickupWindowDraft[];
  onChange: (w: PickupWindowDraft[]) => void;
  lang: "hi" | "en";
}) {
  const hi = lang === "hi";

  function updateWindow(i: number, patch: Partial<PickupWindowDraft>) {
    onChange(windows.map((w, idx) => (idx === i ? { ...w, ...patch } : w)));
  }

  function toggleDay(i: number, day: DayValue) {
    const w = windows[i];
    const has = w.daysActive.includes(day);
    const next = has
      ? w.daysActive.filter((d) => d !== day)
      : [...w.daysActive, day];
    updateWindow(i, { daysActive: next as DayValue[] });
  }

  function addWindow() {
    if (windows.length >= 5) return;
    onChange([
      ...windows,
      {
        labelHi: "",
        labelEn: "",
        startTime: "09:00",
        endTime: "13:00",
        daysActive: ["MON", "TUE", "WED", "THU", "FRI"],
      },
    ]);
  }

  function removeWindow(i: number) {
    if (windows.length <= 1) return;
    onChange(windows.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {windows.map((w, i) => (
          <div
            key={i}
            className="border border-border-DEFAULT dark:border-border-dark rounded-xl p-4 space-y-3 bg-background-DEFAULT dark:bg-background-dark"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--color-text)]">
                {hi ? `स्लॉट ${i + 1}` : `Slot ${i + 1}`}
              </span>
              {windows.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeWindow(i)}
                  className="text-error text-xs font-medium hover:underline"
                >
                  {hi ? "हटाएं" : "Remove"}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs text-muted-DEFAULT dark:text-muted-dark block mb-1">
                  {hi ? "हिंदी नाम *" : "Hindi label *"}
                </label>
                <input
                  value={w.labelHi}
                  onChange={(e) => updateWindow(i, { labelHi: e.target.value })}
                  placeholder="जैसे: सुबह"
                  className="w-full px-2.5 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-xs sm:text-sm outline-none focus:border-kridha-primary"
                />
              </div>
              <div>
                <label className="text-xs text-muted-DEFAULT dark:text-muted-dark block mb-1">
                  {hi ? "अंग्रेजी नाम *" : "English label *"}
                </label>
                <input
                  value={w.labelEn}
                  onChange={(e) => updateWindow(i, { labelEn: e.target.value })}
                  placeholder="e.g. Morning"
                  className="w-full px-2.5 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-xs sm:text-sm outline-none focus:border-kridha-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs text-muted-DEFAULT dark:text-muted-dark block mb-1">
                  {hi ? "शुरू समय (IST) *" : "Start time (IST) *"}
                </label>
                <input
                  type="time"
                  value={w.startTime}
                  onChange={(e) =>
                    updateWindow(i, { startTime: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-xs sm:text-sm outline-none focus:border-kridha-primary"
                />
              </div>
              <div>
                <label className="text-xs text-muted-DEFAULT dark:text-muted-dark block mb-1">
                  {hi ? "बंद होने का समय (IST) *" : "End time (IST) *"}
                </label>
                <input
                  type="time"
                  value={w.endTime}
                  onChange={(e) => updateWindow(i, { endTime: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-xs sm:text-sm outline-none focus:border-kridha-primary"
                />
              </div>
            </div>

            {w.startTime && w.endTime && w.endTime <= w.startTime && (
              <p className="text-error text-xs">
                {hi
                  ? "बंद होने का समय शुरू के समय से बाद होना चाहिए"
                  : "End time must be after start time"}
              </p>
            )}

            <div>
              <label className="text-xs text-muted-DEFAULT dark:text-muted-dark block mb-1.5">
                {hi ? "खुले दिन *" : "Active days *"}
              </label>
              <div className="flex gap-1 flex-wrap">
                {DAYS.map((day) => {
                  const active = w.daysActive.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleDay(i, day.value)}
                      className={`px-2 py-1 rounded-md text-xs font-medium border transition-all ${
                        active
                          ? "border-kridha-primary bg-kridha-secondary dark:bg-kridha-primary/20 text-kridha-primary font-semibold"
                          : "border-border-DEFAULT dark:border-border-dark text-muted-DEFAULT dark:text-muted-dark hover:border-kridha-primary/40"
                      }`}
                    >
                      {hi ? day.hi : day.en}
                    </button>
                  );
                })}
              </div>
              {w.daysActive.length === 0 && (
                <p className="text-error text-xs mt-1">
                  {hi ? "कम से कम 1 दिन चुनें" : "Select at least 1 day"}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {windows.length < 5 && (
        <button
          type="button"
          onClick={addWindow}
          className="w-full py-2.5 border-2 border-dashed border-kridha-primary/40 rounded-xl text-sm font-semibold text-kridha-primary hover:bg-kridha-secondary dark:hover:bg-kridha-primary/10 transition-colors"
        >
          + {hi ? "एक और पिकअप स्लॉट जोड़ें (ज़्यादा से ज़्यादा 5)" : "Add another pickup slot (max 5)"}
        </button>
      )}
    </div>
  );
}

export default function RegisterAsSellerPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const { isLoggedIn, isSeller, loading: authLoading } = useAuth();
  const tSeller = useTranslations("sellerProfile");
  const tError = useTranslations("errors");

  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loadingPincode, setLoadingPincode] = useState(false);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [windows, setWindows] = useState<PickupWindowDraft[]>(DEFAULT_WINDOWS);

  const pincodeCache = useRef<Record<string, { city: string; state: string }>>(
    {},
  );

  const {
    register,
    handleSubmit,
    control,
    setValue,
    trigger,
    formState: { errors },
  } = useForm<RegisterAsSellerInput>({
    resolver: zodResolver(RegisterAsSellerSchema),
    defaultValues: { businessType: "INDIVIDUAL" },
  });

  const formValues = useWatch({ control });
  const businessType = formValues.businessType;

  const STEP_FIELDS: (keyof RegisterAsSellerInput)[][] = [
    [
      "storeName",
      "street",
      "city",
      "state",
      "pincode",
      "businessType",
      "panNo",
      "gstNo",
    ],
    ["accountHolderName", "accountNumber", "ifscCode", "bankName"],
  ];

  const handlePincodeBlur = useCallback(
    async (pincode: string) => {
      if (!/^\d{6}$/.test(pincode)) return;

      if (pincodeCache.current[pincode]) {
        const cached = pincodeCache.current[pincode];
        setValue("city", cached.city, { shouldValidate: true });
        setValue("state", cached.state, { shouldValidate: true });
        setPincodeError(null);
        return;
      }

      setLoadingPincode(true);
      setPincodeError(null);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      try {
        const res = await fetch(`/api/pincode?pincode=${pincode}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          setPincodeError(
            hi
              ? "पिनकोड नहीं मिला — शहर और राज्य स्वयं भरें"
              : "Pincode not found — enter city & state manually",
          );
          return;
        }

        const data = (await res.json()) as { city: string; state: string };
        pincodeCache.current[pincode] = data;
        setValue("city", data.city, { shouldValidate: true });
        setValue("state", data.state, { shouldValidate: true });
        setPincodeError(null);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          setPincodeError(
            hi
              ? "नेटवर्क धीमा है — शहर व राज्य स्वयं भरें"
              : "Network slow — enter city & state manually",
          );
        } else {
          setPincodeError(
            hi
              ? "नेटवर्क त्रुटि — शहर व राज्य स्वयं भरें"
              : "Network error — enter city & state manually",
          );
        }
      } finally {
        clearTimeout(timeout);
        setLoadingPincode(false);
      }
    },
    [hi, setValue],
  );

  function validateWindows(): string | null {
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      if (!w.labelHi.trim())
        return hi
          ? `स्लॉट ${i + 1}: हिंदी नाम ज़रूरी है`
          : `Slot ${i + 1}: Hindi label required`;
      if (!w.labelEn.trim())
        return hi
          ? `स्लॉट ${i + 1}: अंग्रेजी नाम ज़रूरी है`
          : `Slot ${i + 1}: English label required`;
      if (!w.startTime)
        return hi
          ? `स्लॉट ${i + 1}: शुरू का समय ज़रूरी है`
          : `Slot ${i + 1}: Start time required`;
      if (!w.endTime)
        return hi
          ? `स्लॉट ${i + 1}: बंद होने का समय ज़रूरी है`
          : `Slot ${i + 1}: End time required`;
      if (w.endTime <= w.startTime)
        return hi
          ? `स्लॉट ${i + 1}: बंद होने का समय शुरू के समय से बाद होना चाहिए`
          : `Slot ${i + 1}: End time must be after start time`;
      if (w.daysActive.length === 0)
        return hi
          ? `स्लॉट ${i + 1}: कम से कम 1 दिन चुनें`
          : `Slot ${i + 1}: Select at least 1 day`;
    }
    return null;
  }

  async function goNext() {
    setFormError(null);

    if (step < STEP_FIELDS.length) {
      const valid = await trigger(
        STEP_FIELDS[step] as (keyof RegisterAsSellerInput)[],
      );
      if (!valid) return;
    }

    if (step === 2) {
      const windowErr = validateWindows();
      if (windowErr) {
        setFormError(windowErr);
        return;
      }
      setValue("pickupWindows", windows as AddPickupWindowInput[]);
    }

    setStep((s) => s + 1);
  }

  async function onSubmit(values: RegisterAsSellerInput) {
    setFormError(null);
    setLoading(true);

    const windowErr = validateWindows();
    if (windowErr) {
      setFormError(windowErr);
      setStep(2);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/register-as-seller", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          panNo: values.panNo.toUpperCase().trim(),
          ifscCode: values.ifscCode.toUpperCase().trim(),
          gstNo: values.gstNo ? values.gstNo.toUpperCase().trim() : undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        message?: string;
        code?: string;
      } | null;

      if (res.status === 401) {
        router.push("/login?redirect=/seller-registration");
        return;
      }
      if (res.status === 409) {
        setFormError(tError("STORE_EXISTS"));
        setStep(0);
        return;
      }
      if (!res.ok) {
        setFormError(json?.message ?? tError("INTERNAL_ERROR"));
        return;
      }

      // Eagerly hydrate canonical auth cache BEFORE navigating so Buyer Dashboard,
      // RoleToggle, and Seller AuthGuard immediately see `roles: ["BUYER", "SELLER"]`.
      await qc.fetchQuery({
        queryKey: AUTH_QUERY_KEY,
        queryFn: fetchCurrentUser,
        staleTime: 0,
      });
      await qc.invalidateQueries({ queryKey: ["seller-profile"] });

      setSuccess(true);
      window.setTimeout(() => router.replace("/seller/dashboard"), 1800);
    } catch {
      setFormError(tError("NETWORK_ERROR"));
    } finally {
      setLoading(false);
    }
  }

  // Already-registered Seller view (prevents duplicate submissions & directs straight to Seller Dashboard)
  if (!authLoading && isSeller && !success) {
    return (
      <div className="max-w-lg mx-auto bg-[var(--color-surface)] dark:bg-surface-dark rounded-modal shadow-modal border border-[var(--color-border)] p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary flex items-center justify-center mx-auto">
          <Store className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-[var(--color-text)]">
          {hi ? "आप पहले से विक्रेता के रूप में पंजीकृत हैं" : "You Are Already Registered as a Seller"}
        </h1>
        <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
          {hi
            ? "अपने विक्रेता डैशबोर्ड पर जाएं और अपने स्टोर, KYC स्थिति, सामान और ऑर्डर प्रबंधित करें।"
            : "Open your Seller Dashboard to check your KYC verification status, manage pickup windows, and list products."}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Button variant="primary" size="lg" className="flex-1" asChild>
            <Link
              href="/seller/dashboard"
              className="inline-flex items-center justify-center gap-2"
            >
              {hi ? "विक्रेता डैशबोर्ड पर जाएं" : "Go to Seller Dashboard"}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link href="/profile/dashboard">
              {hi ? "खरीदार डैशबोर्ड" : "Buyer Dashboard"}
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="max-w-lg mx-auto bg-[var(--color-surface)] dark:bg-surface-dark rounded-modal shadow-modal border border-[var(--color-border)] p-8 flex flex-col items-center justify-center gap-4 text-center">
        <div className="w-16 h-16 rounded-full bg-success-light flex items-center justify-center">
          <CheckCircle2 className="w-9 h-9 text-success-dark" />
        </div>
        <h2 className="text-h4 font-bold text-[var(--color-text)]">
          {tSeller("SUBMITTED")}
        </h2>
        <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark max-w-sm">
          {tSeller("VERIFICATION_PENDING")}
        </p>
        <Button variant="primary" size="md" asChild>
          <Link
            href="/seller/dashboard"
            className="inline-flex items-center gap-1.5"
          >
            {hi ? "विक्रेता डैशबोर्ड खोलें" : "Open Seller Dashboard"}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </Button>
        <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark animate-pulse-slow">
          {hi
            ? "विक्रेता डैशबोर्ड पर जा रहे हैं..."
            : "Redirecting to Seller Dashboard..."}
        </p>
      </div>
    );
  }

  const STEP_LABELS = [
    hi ? "दुकान विवरण" : "Store Info",
    hi ? "बैंक विवरण" : "Bank Details",
    hi ? "पिकअप समय" : "Pickup Times",
    hi ? "कन्फर्म करें" : "Confirm",
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-[var(--color-surface)] dark:bg-surface-dark rounded-modal shadow-modal border border-[var(--color-border)] p-5 sm:p-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
          <div>
            <h1 className="text-h3 font-bold text-[var(--color-text)]">
              {tSeller("REGISTER_AS_SELLER")}
            </h1>
            <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark mt-0.5">
              {tSeller("RECEIVE_ADVANCE")}
            </p>
          </div>
          {isLoggedIn && (
            <Link
              href="/profile/dashboard"
              className="text-xs font-semibold text-kridha-primary hover:underline self-start sm:self-center"
            >
              ← {hi ? "खरीदार डैशबोर्ड" : "Back to Dashboard"}
            </Link>
          )}
        </div>

        <StepIndicator current={step} labels={STEP_LABELS} />

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* ══════════════════ STEP 0 — Store Info (2-col on md+) ═══════════ */}
          {step === 0 && (
            <div className="space-y-4 animate-fade-up">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Input
                    label={tSeller("STORE_NAME_LABEL")}
                    placeholder={tSeller("STORE_NAME_PLACEHOLDER")}
                    maxLength={100}
                    {...register("storeName")}
                    error={
                      errors.storeName ? tSeller("STORE_NAME_SHORT") : undefined
                    }
                  />
                  <FieldHint>
                    {hi
                      ? "3–100 अक्षर · आपकी दुकान या मिल का आधिकारिक नाम"
                      : "3–100 characters · official store or mill name"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("STREET_LABEL")}
                    placeholder={tSeller("STREET_PLACEHOLDER")}
                    maxLength={200}
                    {...register("street")}
                    error={errors.street ? tSeller("STREET_SHORT") : undefined}
                  />
                  <FieldHint>
                    {hi
                      ? "कम से कम 5 अक्षर · दुकान संख्या, गली या मंडी का पता"
                      : "Min 5 characters · shop number, road or mandi address"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("LINE2_LABEL")}
                    placeholder={tSeller("LINE2_PLACEHOLDER")}
                    maxLength={100}
                    {...register("line2")}
                  />
                  <FieldHint>
                    {hi ? "ज़रूरी नहीं · इलाका / मोहल्ला" : "Optional · locality or area"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("LANDMARK_LABEL")}
                    placeholder={tSeller("LANDMARK_PLACEHOLDER")}
                    maxLength={100}
                    {...register("landmark")}
                  />
                  <FieldHint>
                    {hi
                      ? "ज़रूरी नहीं · पास का प्रमुख स्थान"
                      : "Optional · nearby landmark for pickup"}
                  </FieldHint>
                </div>
              </div>

              {/* Pincode + City + State in one compact 3-col row on md+ */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <Input
                    label={tSeller("PINCODE_LABEL")}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="273001"
                    {...register("pincode")}
                    onBlur={(e) => handlePincodeBlur(e.target.value)}
                    error={
                      errors.pincode ? tSeller("PINCODE_INVALID") : undefined
                    }
                  />
                  {loadingPincode ? (
                    <p className="text-[11px] text-kridha-primary mt-1 flex items-center gap-1.5">
                      <span className="w-3 h-3 border-2 border-kridha-primary/30 border-t-kridha-primary rounded-full animate-spin inline-block" />
                      {hi ? "लोकेशन खोज रहे हैं..." : "Fetching location..."}
                    </p>
                  ) : pincodeError ? (
                    <p className="text-[11px] text-warning-dark dark:text-warning mt-1">
                      {pincodeError}
                    </p>
                  ) : (
                    <FieldHint>
                      {hi
                        ? "ठीक 6 अंक · शहर व राज्य स्वतः भर जाएंगे"
                        : "Exactly 6 digits · auto-fills city & state"}
                    </FieldHint>
                  )}
                </div>

                <div>
                  <Input
                    label={tSeller("CITY_LABEL")}
                    placeholder="Gorakhpur"
                    maxLength={50}
                    {...register("city")}
                    error={errors.city ? tSeller("CITY_SHORT") : undefined}
                  />
                  <FieldHint>
                    {hi ? "2–50 अक्षर (संपादन योग्य)" : "2–50 chars (editable)"}
                  </FieldHint>
                </div>

                <div>
                  <label className="text-label-md font-medium text-[var(--color-text)] mb-1.5 block">
                    {tSeller("STATE_LABEL")}
                  </label>
                  <select
                    {...register("state")}
                    className="w-full px-3 py-2.5 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-body-sm outline-none focus:border-kridha-primary focus:ring-2 focus:ring-kridha-primary/20 transition-all min-h-touch"
                  >
                    <option value="">
                      {hi ? "राज्य चुनें" : "Select state"}
                    </option>
                    {STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {errors.state && (
                    <p className="text-error text-label-xs mt-1">
                      {tSeller("STATE_SHORT")}
                    </p>
                  )}
                </div>
              </div>

              {/* Business type — 4-col compact row on sm+ */}
              <div>
                <p className="text-label-md font-medium text-[var(--color-text)] mb-2">
                  {tSeller("BUSINESS_TYPE_LABEL")}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BUSINESS_TYPES.map((bt) => (
                    <button
                      key={bt.value}
                      type="button"
                      onClick={() => setValue("businessType", bt.value)}
                      className={`px-3 py-2 rounded-lg border-2 text-xs sm:text-label-sm font-medium text-center transition-all min-h-touch ${
                        businessType === bt.value
                          ? "border-kridha-primary bg-kridha-secondary dark:bg-kridha-primary/20 text-kridha-primary font-semibold"
                          : "border-border-DEFAULT dark:border-border-dark text-muted-DEFAULT dark:text-muted-dark hover:border-kridha-primary/50"
                      }`}
                    >
                      {hi ? bt.hi : bt.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* PAN + GST */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Input
                    label={tSeller("PAN_LABEL")}
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    {...register("panNo", {
                      onChange: (e) => {
                        e.target.value = e.target.value.toUpperCase();
                      },
                    })}
                    error={errors.panNo ? tSeller("PAN_INVALID") : undefined}
                  />
                  <FieldHint>
                    {hi
                      ? "ज़रूरी · 10 अक्षर (5 अक्षर + 4 अंक + 1 अक्षर, जैसे ABCDE1234F)"
                      : "Required · 10 chars: 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("GST_LABEL")}
                    placeholder="09ABCDE1234F1Z5"
                    maxLength={15}
                    {...register("gstNo", {
                      onChange: (e) => {
                        e.target.value = e.target.value.toUpperCase();
                      },
                    })}
                  />
                  <FieldHint>
                    {hi
                      ? "ज़रूरी नहीं · 15 अक्षरों का GSTIN (यदि लागू हो)"
                      : "Optional · 15-character GSTIN if GST-registered"}
                  </FieldHint>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="w-full sm:w-auto sm:min-w-[220px]"
                  onClick={goNext}
                >
                  {tSeller("NEXT_BANK")} →
                </Button>
              </div>
            </div>
          )}

          {/* ══════════════════ STEP 1 — Bank Details (2-col on md+) ═════════ */}
          {step === 1 && (
            <div className="space-y-4 animate-fade-up">
              <div className="bg-kridha-secondary dark:bg-kridha-primary/15 border border-kridha-primary/30 rounded-xl p-3.5 flex items-start gap-3">
                <svg
                  className="w-5 h-5 text-kridha-primary flex-shrink-0 mt-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <p className="text-xs sm:text-label-sm text-kridha-primary dark:text-kridha-primary/90 leading-relaxed">
                  {tSeller("BANK_INFO_NOTE")}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Input
                    label={tSeller("ACCOUNT_HOLDER_LABEL")}
                    placeholder={tSeller("ACCOUNT_HOLDER_PLACEHOLDER")}
                    maxLength={100}
                    {...register("accountHolderName")}
                    error={
                      errors.accountHolderName
                        ? tSeller("ACCOUNT_NAME_SHORT")
                        : undefined
                    }
                  />
                  <FieldHint>
                    {hi
                      ? "3–100 अक्षर · बैंक पासबुक के अनुसार पूरा नाम"
                      : "3–100 chars · exact name as printed on bank passbook"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("ACCOUNT_NUMBER_LABEL")}
                    inputMode="numeric"
                    maxLength={18}
                    placeholder="11223344556677"
                    {...register("accountNumber")}
                    error={
                      errors.accountNumber
                        ? tSeller("ACCOUNT_INVALID")
                        : undefined
                    }
                  />
                  <FieldHint>
                    {hi
                      ? "9–18 अंक · AES-256-GCM एन्क्रिप्शन के साथ सुरक्षित"
                      : "9–18 digits · stored AES-256-GCM encrypted at rest"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("IFSC_LABEL")}
                    placeholder="SBIN0001234"
                    maxLength={11}
                    style={{ textTransform: "uppercase" }}
                    {...register("ifscCode", {
                      onChange: (e) => {
                        e.target.value = e.target.value.toUpperCase();
                      },
                    })}
                    error={
                      errors.ifscCode ? tSeller("IFSC_INVALID") : undefined
                    }
                  />
                  <FieldHint>
                    {hi
                      ? "ठीक 11 अक्षर · 4 अक्षर + 0 + 6 अंक/अक्षर (जैसे SBIN0001234)"
                      : "Exactly 11 chars · 4 letters + 0 + 6 alphanumeric (e.g. SBIN0001234)"}
                  </FieldHint>
                </div>

                <div>
                  <Input
                    label={tSeller("BANK_NAME_LABEL")}
                    placeholder={tSeller("BANK_NAME_PLACEHOLDER")}
                    maxLength={100}
                    {...register("bankName")}
                    error={errors.bankName ? tSeller("BANK_SHORT") : undefined}
                  />
                  <FieldHint>
                    {hi
                      ? "3–100 अक्षर (जैसे State Bank of India)"
                      : "3–100 chars (e.g. State Bank of India, HDFC Bank)"}
                  </FieldHint>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-1 sm:flex-none sm:min-w-[140px]"
                  onClick={() => {
                    setStep(0);
                    setFormError(null);
                  }}
                >
                  ← {tSeller("BACK")}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="flex-1 sm:ml-auto sm:flex-none sm:min-w-[220px]"
                  onClick={goNext}
                >
                  {tSeller("NEXT_WINDOWS")} →
                </Button>
              </div>
            </div>
          )}

          {/* ══════════════════ STEP 2 — Pickup Windows ══════════════════════ */}
          {step === 2 && (
            <div className="space-y-4 animate-fade-up">
              <div className="bg-kridha-secondary dark:bg-kridha-primary/15 border border-kridha-primary/30 rounded-xl p-3.5 flex items-start gap-3">
                <svg
                  className="w-5 h-5 text-kridha-primary flex-shrink-0 mt-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <div>
                  <p className="text-xs sm:text-label-sm font-semibold text-kridha-primary">
                    {hi ? "पिकअप का समय क्या हैं?" : "What are Pickup Windows?"}
                  </p>
                  <p className="text-xs text-kridha-primary/80 dark:text-kridha-primary/70 mt-0.5 leading-relaxed">
                    {hi
                      ? "वे समय स्लॉट जब खरीदार आपकी दुकान से सामान ले जा सकते हैं (कम से कम 1 स्लॉट, बंद होने का समय शुरू से बाद होना चाहिए)।"
                      : "Time slots when buyers can visit your store for pickup (min 1 slot; end time must be after start time)."}
                  </p>
                </div>
              </div>

              <PickupWindowEditor
                windows={windows}
                onChange={setWindows}
                lang={lang}
              />

              {formError && (
                <div className="bg-error-light border border-error/30 rounded-xl px-4 py-3 text-label-sm text-error-dark">
                  {formError}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-1 sm:flex-none sm:min-w-[140px]"
                  onClick={() => {
                    setStep(1);
                    setFormError(null);
                  }}
                >
                  ← {tSeller("BACK")}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="flex-1 sm:ml-auto sm:flex-none sm:min-w-[220px]"
                  onClick={goNext}
                >
                  {hi ? "डिटेल जांचें →" : "Review Details →"}
                </Button>
              </div>
            </div>
          )}

          {/* ══════════════════ STEP 3 — Confirm & Submit (2-col on md+) ═════ */}
          {step === 3 && (
            <div className="space-y-4 animate-fade-up">
              <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark">
                {tSeller("VERIFY_BEFORE_SUBMIT")}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-background-DEFAULT dark:bg-background-dark rounded-xl border border-border-DEFAULT dark:border-border-dark overflow-hidden">
                  <div className="px-4 py-2.5 bg-kridha-secondary dark:bg-kridha-primary/10 border-b border-border-DEFAULT dark:border-border-dark">
                    <p className="text-sm font-semibold text-kridha-primary">
                      {tSeller("STORE_DETAILS_SECTION")}
                    </p>
                  </div>
                  <div className="px-4 py-3 space-y-2">
                    <SummaryRow
                      label={tSeller("FIELD_NAME")}
                      value={formValues.storeName}
                    />
                    <SummaryRow
                      label={tSeller("FIELD_ADDRESS")}
                      value={`${formValues.street ?? ""}, ${formValues.city ?? ""}, ${formValues.state ?? ""} - ${formValues.pincode ?? ""}`}
                    />
                    <SummaryRow
                      label={tSeller("FIELD_BUSINESS_TYPE")}
                      value={
                        BUSINESS_TYPES.find((b) => b.value === businessType)?.[
                          hi ? "hi" : "en"
                        ]
                      }
                    />
                    <SummaryRow label="PAN" value={formValues.panNo} />
                    {formValues.gstNo && (
                      <SummaryRow label="GST" value={formValues.gstNo} />
                    )}
                  </div>
                </div>

                <div className="bg-background-DEFAULT dark:bg-background-dark rounded-xl border border-border-DEFAULT dark:border-border-dark overflow-hidden">
                  <div className="px-4 py-2.5 bg-kridha-secondary dark:bg-kridha-primary/10 border-b border-border-DEFAULT dark:border-border-dark">
                    <p className="text-sm font-semibold text-kridha-primary">
                      {tSeller("BANK_DETAILS_SECTION")}
                    </p>
                  </div>
                  <div className="px-4 py-3 space-y-2">
                    <SummaryRow
                      label={tSeller("accountHolderName")}
                      value={formValues.accountHolderName}
                    />
                    <SummaryRow
                      label={tSeller("accountNumber")}
                      value={`****${formValues.accountNumber?.slice(-4) ?? ""}`}
                    />
                    <SummaryRow
                      label={tSeller("ifscCode")}
                      value={formValues.ifscCode}
                    />
                    <SummaryRow
                      label={tSeller("bankName")}
                      value={formValues.bankName}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-background-DEFAULT dark:bg-background-dark rounded-xl border border-border-DEFAULT dark:border-border-dark overflow-hidden">
                <div className="px-4 py-2.5 bg-kridha-secondary dark:bg-kridha-primary/10 border-b border-border-DEFAULT dark:border-border-dark">
                  <p className="text-sm font-semibold text-kridha-primary">
                    {hi ? "⏰ पिकअप का समय" : "⏰ Pickup Windows"}
                  </p>
                </div>
                <div className="px-4 py-3 space-y-2">
                  {windows.map((w, i) => (
                    <SummaryRow
                      key={i}
                      label={hi ? w.labelHi : w.labelEn}
                      value={`${w.startTime}–${w.endTime} IST · ${w.daysActive
                        .map(
                          (d) => DAYS.find((x) => x.value === d)?.[hi ? "hi" : "en"],
                        )
                        .join(" ")}`}
                    />
                  ))}
                </div>
              </div>

              <div className="bg-kridha-accent/10 border border-kridha-accent/30 rounded-xl p-3.5">
                <p className="text-xs sm:text-label-sm text-yellow-800 dark:text-yellow-200 leading-relaxed">
                  {tSeller("SUBMIT_WARNING")}
                </p>
              </div>

              {formError && (
                <div className="bg-error-light border border-error/30 rounded-xl px-4 py-3 text-label-sm text-error-dark">
                  {formError}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-1 sm:flex-none sm:min-w-[140px]"
                  onClick={() => {
                    setStep(2);
                    setFormError(null);
                  }}
                >
                  ← {tSeller("BACK")}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="flex-1 sm:ml-auto sm:flex-none sm:min-w-[220px]"
                  loading={loading}
                >
                  {tSeller("SUBMIT")}
                </Button>
              </div>
            </div>
          )}
        </form>

        {step === 0 && !isLoggedIn && (
          <p className="text-center text-label-sm text-muted-DEFAULT dark:text-muted-dark mt-6">
            {tSeller("ALREADY_HAVE_ACCOUNT")}
            <Link
              href="/login"
              className="text-kridha-primary hover:underline font-semibold ml-1"
            >
              {tSeller("LOGIN")}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
