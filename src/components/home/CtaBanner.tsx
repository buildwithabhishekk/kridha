"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ShieldCheck, BadgeCheck, Lock } from "lucide-react";
import { useLangStore } from "@/stores/langStore";

export function CtaBanner() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const trustSignals = [
    { icon: Lock, label: hi ? "सुरक्षित ऑनलाइन भुगतान" : "Secure Payments" },
    { icon: BadgeCheck, label: hi ? "सत्यापित विक्रेता" : "Verified Sellers" },
    {
      icon: ShieldCheck,
      label: hi ? "खरीदार सुरक्षा गारंटी" : "Buyer Protection",
    },
  ];

  return (
    <section className="relative bg-kridha-secondary/60 dark:bg-surface-dark border-t border-border-DEFAULT dark:border-border-dark py-16">
      <div className="max-w-page mx-auto px-page-x md:px-page-x-md">
        <div className="lg:flex lg:items-center lg:justify-between lg:gap-16">
          <div className="lg:w-1/2">
            <h2 className="text-display-sm font-bold text-[var(--color-text)] mb-3 tracking-tight">
              {hi
                ? "ताज़ा और शुद्ध सामान, सीधे स्थानीय सप्लायर से।"
                : "Buy fresh, direct from local suppliers."}
            </h2>
            <p className="text-body-md text-muted-DEFAULT dark:text-muted-dark mb-7 max-w-[460px]">
              {hi
                ? "न कोई बिचौलिया, न कोई अतिरिक्त मार्जिन। सत्यापित विक्रेताओं और सुरक्षित भुगतान के साथ आज ही जुड़ें।"
                : "No middlemen, no hidden markups. Join the marketplace built on verified sellers and protected payments."}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Button variant="primary" size="lg" asChild>
                <Link href="/signup">
                  {hi ? "खरीदारी शुरू करें" : "Start Buying"}
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="bg-white dark:bg-gray-900 border-2 border-kridha-primary text-kridha-primary hover:bg-kridha-primary hover:text-white"
                asChild
              >
                <Link href="/signup?role=seller">
                  {hi ? "विक्रेता बनें" : "Become a Seller"}
                </Link>
              </Button>
            </div>
          </div>

          <div className="lg:w-1/2 mt-10 lg:mt-0">
            <div className="flex flex-col gap-3.5 lg:items-end">
              {trustSignals.map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="flex items-center gap-2 text-label-sm font-medium text-[var(--color-text)]"
                >
                  <Icon className="w-4 h-4 text-kridha-primary flex-shrink-0" />
                  {label}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
