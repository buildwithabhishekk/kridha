"use client";

import { useLangStore } from "@/stores/langStore";

export function WhyKridha() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const reasons = [
    {
      icon: "₹",
      title: hi ? "सीधे स्थानीय सप्लायर से थोक भाव" : "Direct Wholesale Rates",
      desc: hi
        ? "बिना बिचौलियों के पारदर्शी थोक प्राइस टियर्स"
        : "Transparent bulk price tiers directly from mills and mandis",
    },
    {
      icon: "📍",
      title: hi ? "नज़दीकी लोकेशन खोज" : "Hyperlocal Radius Search",
      desc: hi
        ? "अपने 1–50 किमी दायरे में उपलब्ध स्टॉक तुरंत देखें"
        : "Find live stock from verified suppliers within 1–50 km",
    },
    {
      icon: "🛡️",
      title: hi ? "सुरक्षित दो-चरण पेमेंट" : "Two-Phase Payment Safety",
      desc: hi
        ? "पहले छोटा एडवांस, माल जाँचने के बाद ही बाकी पेमेंट"
        : "Pay a small advance online and settle balance only after inspection",
    },
    {
      icon: "⭐",
      title: hi ? "भरोसेमंद विक्रेता स्कोर" : "Verified Reliability Scores",
      desc: hi
        ? "KYC वेरिफाइड दुकानदार और खरीदारों की वास्तविक रेटिंग"
        : "Admin-verified sellers with transparent pickup reliability scores",
    },
  ];

  const stats = [
    { value: "50+", label: hi ? "स्थानीय सप्लायर" : "Local Suppliers" },
    { value: "₹0", label: hi ? "डिलीवरी चार्ज" : "Delivery Fees" },
    { value: "100%", label: hi ? "सुरक्षित एडवांस" : "Protected Advance" },
  ];

  return (
    <section className="bg-kridha-gradient py-16 text-white">
      <div className="max-w-page mx-auto px-page-x md:px-page-x-md text-center">
        <h2 className="text-display-sm font-bold mb-3">
          {hi ? "Kridha क्यों चुनें?" : "Why Choose Kridha?"}
        </h2>
        <p className="text-body-md text-white/85 mb-10 max-w-2xl mx-auto">
          {hi
            ? "पूर्वी उत्तर प्रदेश के किराना व्यापारियों और थोक खरीदारों के लिए भरोसेमंद मंच"
            : "Built for Eastern UP kirana shopkeepers and bulk buyers who value transparency and trust."}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
          {reasons.map((reason, index) => (
            <div
              key={index}
              className="bg-white/10 backdrop-blur border border-white/20 rounded-card p-4 sm:p-5"
            >
              <div className="w-11 h-11 bg-white/20 rounded-full flex items-center justify-center text-xl mb-3.5 mx-auto">
                {reason.icon}
              </div>
              <h3 className="text-base font-bold mb-1.5">{reason.title}</h3>
              <p className="text-xs text-white/85 leading-relaxed">
                {reason.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-6 max-w-2xl mx-auto">
          {stats.map((s) => (
            <div key={s.label}>
              <div className="text-2xl sm:text-display-sm font-bold text-kridha-accent">
                {s.value}
              </div>
              <div className="text-xs sm:text-body-sm text-white/85 mt-1">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
