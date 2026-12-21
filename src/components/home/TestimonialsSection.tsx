"use client";

import { useLangStore } from "@/stores/langStore";

export function TestimonialsSection() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const useCases = [
    {
      quote: hi
        ? "पहले सरसों का तेल खरीदने के लिए तीन अलग-अलग मंडियों में आधा दिन लग जाता था। अब एक ऑर्डर, एक पिकअप — काम आसान हो गया।"
        : "We used to spend half a day sourcing mustard oil from three different mandis. Now one order, one pickup, done.",
      name: hi ? "रमेश गुप्ता" : "R. Gupta",
      role: hi ? "किराना स्टोर" : "Kirana Store",
      location: hi ? "गोरखपुर" : "Gorakhpur",
      type: hi ? "खरीदार" : "Buyer",
    },
    {
      quote: hi
        ? "थोक प्राइस टियर्स से हम पहले ही सही भाव दिखा देते हैं, जिससे हर ऑर्डर पर मोलभाव का समय बचता है।"
        : "Selling in bulk tiers meant we could quote a fair price upfront instead of haggling over every order.",
      name: hi ? "सुरेश यादव" : "S. Yadav",
      role: hi ? "राइस मिल" : "Rice Mill",
      location: hi ? "देवरिया" : "Deoria",
      type: hi ? "विक्रेता" : "Supplier",
    },
    {
      quote: hi
        ? "OTP पिकअप से पूरा भरोसा रहता है — पहले माल अपनी आँखों से देखते हैं, तभी बाकी पैसे चुकाते हैं।"
        : "OTP pickup meant we didn't have to pay 100% upfront and just hope the order matched what was listed.",
      name: hi ? "मनोज सिंह" : "M. Singh",
      role: hi ? "रेस्टोरेंट" : "Restaurant",
      location: hi ? "गोरखपुर" : "Gorakhpur",
      type: hi ? "खरीदार" : "Buyer",
    },
  ];

  return (
    <section className="bg-background-subtle dark:bg-gray-800/60 py-16">
      <div className="max-w-page mx-auto px-page-x md:px-page-x-md">
        <div className="mb-10 max-w-[560px]">
          <h2 className="text-h3 font-bold text-[var(--color-text)] mb-2">
            {hi
              ? "खरीदारों और सप्लायर्स के लिए निर्मित"
              : "Built for Buyers and Suppliers"}
          </h2>
          <p className="text-body-sm text-[var(--color-text-muted)]">
            {hi
              ? "देखें कि स्थानीय व्यापारी रोज़ाना Kridha का उपयोग कैसे करते हैं।"
              : "How local businesses use Kridha for everyday replenishment."}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
          {useCases.map((item, index) => (
            <div
              key={index}
              className="bg-[var(--color-surface)] dark:bg-surface-dark rounded-card shadow-card p-6 border border-[var(--color-border)] flex flex-col"
            >
              <span className="text-[11px] font-bold text-kridha-primary uppercase tracking-wider mb-3">
                {item.type}
              </span>
              <p className="text-body-sm text-[var(--color-text)] leading-relaxed mb-6 flex-1">
                &ldquo;{item.quote}&rdquo;
              </p>
              <div className="flex items-center gap-3 pt-4 border-t border-[var(--color-border)]">
                <div className="flex items-center justify-center w-9 h-9 rounded-full bg-kridha-primary/15 text-kridha-primary text-sm font-bold flex-shrink-0">
                  {item.name.charAt(0)}
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--color-text)]">
                    {item.name}
                  </div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {item.role} · {item.location}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
