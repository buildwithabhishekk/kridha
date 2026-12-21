"use client";

import Image from "next/image";
import { useLangStore } from "@/stores/langStore";

export function HowItWorks() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const steps = [
    {
      image: "/images/social-media.webp",
      title: hi ? "नज़दीकी सामान खोजें" : "Discover Nearby Suppliers",
      desc: hi
        ? "अपने आसपास 1–50 किमी के वेरिफाइड स्थानीय व्यापारियों और मिलों के थोक भाव देखें।"
        : "Browse verified local wholesalers and mills within 1–50 km with transparent bulk price tiers.",
    },
    {
      image: "/images/payment-img.webp",
      title: hi ? "छोटे एडवांस से स्टॉक बुक करें" : "Reserve with Small Advance",
      desc: hi
        ? "अपना पिकअप समय चुनें और छोटा ऑनलाइन एडवांस देकर स्टॉक सुरक्षित करें।"
        : "Pick your IST pickup slot and pay a small booking advance via Razorpay to lock stock.",
    },
    {
      image: "/images/onboarding.webp",
      title: hi ? "जाँचें, पेमेंट करें और ले जाएं" : "Inspect, Settle & Self-Pickup",
      desc: hi
        ? "दुकान पर माल जाँचें, बाकी राशि चुकाएं और 4-अंकों का OTP दिखाकर ऑर्डर पूरा करें।"
        : "Inspect goods at the store, pay the remaining balance, and share your 4-digit OTP to complete.",
    },
  ];

  return (
    <section
      id="how"
      className="bg-kridha-secondary/30 dark:bg-gray-800/50 py-16"
    >
      <div className="max-w-page mx-auto px-page-x md:px-page-x-md">
        <div className="text-center mb-10">
          <h2 className="text-h2 font-bold text-[var(--color-text)] mb-3">
            {hi ? "Kridha कैसे काम करता है" : "How Kridha Works"}
          </h2>
          <p className="text-body-sm text-[var(--color-text-muted)] max-w-xl mx-auto">
            {hi
              ? "बिना डिलीवरी चार्ज और बिना बिचौलियों के सीधा और सुरक्षित थोक व्यापार"
              : "Direct, transparent hyperlocal wholesale self-pickup in three simple steps."}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
          {steps.map((step, index) => (
            <div
              key={index}
              className="bg-[var(--color-surface)] dark:bg-surface-dark rounded-card shadow-card p-5 lg:p-6 border border-[var(--color-border)]"
            >
              <div className="w-9 h-9 bg-kridha-primary text-white rounded-full flex items-center justify-center font-bold text-sm mb-4">
                {index + 1}
              </div>
              <Image
                src={step.image}
                alt={step.title}
                width={200}
                height={150}
                className="h-28 lg:h-36 object-contain mx-auto mb-4"
                loading="lazy"
              />
              <h3 className="text-h5 font-semibold text-[var(--color-text)] mb-2">
                {step.title}
              </h3>
              <p className="text-body-sm text-[var(--color-text-muted)] leading-relaxed">
                {step.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-16 max-w-4xl mx-auto">
          <div className="text-center mb-6">
            <h3 className="text-h3 font-bold text-[var(--color-text)]">
              {hi ? "Kridha का डेमो देखें" : "See Kridha in Action"}
            </h3>
            <p className="mt-2 text-body-sm text-[var(--color-text-muted)]">
              {hi
                ? "सामान खोजने से लेकर ऑनलाइन एडवांस और पिकअप तक का पूरा तरीका देखें।"
                : "Watch the complete buyer journey — from PostGIS nearby discovery to secure checkout."}
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] shadow-card bg-[var(--color-surface)]">
            <video
              controls
              preload="metadata"
              playsInline
              disablePictureInPicture
              controlsList="nodownload"
              className="block w-full h-auto"
              poster="/images/demo-thumbnail.png"
            >
              <source src="/videos/buyer-flow.mp4" type="video/mp4" />
            </video>
          </div>
        </div>
      </div>
    </section>
  );
}
