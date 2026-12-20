"use client";

import Link from "next/link";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { MessageCircleQuestion, Mail } from "lucide-react";
import { useLangStore } from "@/stores/langStore";

const FAQS = [
  {
    id: "q1",
    qEn: "How does Kridha work?",
    qHi: "Kridha कैसे काम करता है?",
    aEn: "Browse nearby verified suppliers, pick your pickup window and date, and pay a small advance online to reserve stock. Visit the store, inspect the goods, pay the remaining balance via Razorpay payment link, and share your 4-digit OTP to complete pickup.",
    aHi: "अपने पास के सत्यापित सप्लायर चुनें, पिकअप तारीख और समय तय करें और छोटा एडवांस ऑनलाइन देकर स्टॉक बुक करें। दुकान पर जाकर सामान जाँचें, बाकी राशि Razorpay लिंक से चुकाएं और 4-अंकों का OTP बताकर सामान ले लें।",
  },
  {
    id: "q2",
    qEn: "Is my payment secure?",
    qHi: "क्या मेरा भुगतान सुरक्षित है?",
    aEn: "Yes. All advance and remaining payments run through Razorpay with server-side HMAC-SHA256 signature verification, amount/currency validation, and idempotent webhook reconciliation.",
    aHi: "हाँ। सभी एडवांस और बकाया भुगतान Razorpay के माध्यम से सर्वर-साइड HMAC-SHA256 सत्यापन और सुरक्षित रिकॉन्सिलिएशन के साथ होते हैं।",
  },
  {
    id: "q3",
    qEn: "How are sellers verified?",
    qHi: "विक्रेताओं का सत्यापन कैसे होता है?",
    aEn: "Every seller submits PAN, bank details (stored AES-256-GCM encrypted at rest), and store address for admin KYC review before they can list products.",
    aHi: "हर विक्रेता को उत्पाद जोड़ने से पहले पैन, बैंक विवरण (AES-256-GCM एन्क्रिप्टेड) और दुकान के पते की एडमिन KYC जांच से गुज़रना होता है।",
  },
  {
    id: "q4",
    qEn: "What if the goods do not match what was listed?",
    qHi: "यदि सामान दिखाए गए विवरण से मेल न खाए तो क्या होगा?",
    aEn: "Because you pay only a small booking advance online and inspect the goods in person before paying the balance, you retain full leverage at pickup.",
    aHi: "चूँकि आप ऑनलाइन केवल छोटा बुकिंग एडवांस देते हैं और पूरा भुगतान दुकान पर सामान देखने के बाद ही करते हैं, इसलिए गुणवत्ता जाँचे बिना आपको बाकी राशि नहीं देनी होती।",
  },
  {
    id: "q5",
    qEn: "Can I cancel my order?",
    qHi: "क्या मैं अपना ऑर्डर रद्द (Cancel) कर सकता हूँ?",
    aEn: "Orders in PENDING or CONFIRMED state can be cancelled before pickup. Cancelling 24h+ ahead qualifies for a 100% advance refund; 2–24h ahead qualifies for 50%; seller cancellations always refund 100%.",
    aHi: "पिकअप से पहले PENDING या CONFIRMED ऑर्डर रद्द किए जा सकते हैं। 24 घंटे पहले रद्द करने पर 100% और 2–24 घंटे के बीच 50% एडवांस रिफंड मिलता है; विक्रेता द्वारा रद्द करने पर हमेशा 100% रिफंड होता है।",
  },
  {
    id: "q6",
    qEn: "Which cities are supported?",
    qHi: "कौन-कौन से शहर उपलब्ध हैं?",
    aEn: "Kridha focuses on Tier-2/3 Eastern Uttar Pradesh clusters (Gorakhpur, Deoria, Pipraich, Sahjanwa, and nearby mandis) using PostGIS radius search.",
    aHi: "Kridha वर्तमान में पूर्वी उत्तर प्रदेश के गोरखपुर, देवरिया, पिपराइच, सहजनवां और आसपास की मंडियों में PostGIS दूरी खोज के साथ उपलब्ध है।",
  },
];

export function KridhaFAQ() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  return (
    <section className="py-16 bg-background-DEFAULT dark:bg-background-dark">
      <div className="max-w-2xl mx-auto px-4 sm:px-6">
        <div className="text-center mb-10">
          <p className="text-xs font-semibold text-kridha-primary tracking-widest uppercase mb-2">
            {hi ? "अक्सर पूछे जाने वाले सवाल" : "Common Questions"}
          </p>
          <h2 className="text-h2 font-bold text-[var(--color-text)] mb-3">
            {hi ? "आपकी सभी शंकाओं के उत्तर" : "Everything you need to know"}
          </h2>
          <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark">
            {hi ? "अपना उत्तर नहीं मिला? " : "Can't find your answer? "}
            <Link
              href="/support"
              className="text-kridha-primary font-semibold hover:underline"
            >
              {hi ? "सहायता केंद्र पर जाएं" : "Visit Help Centre"}
            </Link>
            {hi ? " या हमें सीधे ईमेल करें।" : " or email us directly."}
          </p>
        </div>

        <Accordion type="single" collapsible className="flex flex-col gap-2">
          {FAQS.map((faq) => (
            <AccordionItem
              key={faq.id}
              value={faq.id}
              className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark px-5"
            >
              <AccordionTrigger className="flex items-center gap-3 py-4 text-left hover:no-underline group">
                <MessageCircleQuestion
                  className="w-4 h-4 flex-shrink-0 text-kridha-primary"
                  aria-hidden
                />
                <span className="text-label-md font-semibold text-[var(--color-text)] group-data-[state=open]:text-kridha-primary">
                  {hi ? faq.qHi : faq.qEn}
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-4 pl-7">
                <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                  {hi ? faq.aHi : faq.aEn}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-3 p-5 rounded-xl bg-kridha-secondary/50 dark:bg-kridha-primary/10 border border-kridha-primary/20">
          <p className="text-label-sm text-[var(--color-text)] font-medium">
            {hi
              ? "कोई सुझाव या सवाल है? हमसे संपर्क करें।"
              : "Have a question or feedback on Kridha?"}
          </p>
          <a
            href="mailto:buildwithabhishek.k@gmail.com"
            className="inline-flex items-center gap-2 px-4 py-2 bg-kridha-primary text-white font-semibold text-label-sm rounded-lg hover:bg-kridha-primary-hover transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            {hi ? "ईमेल करें" : "Email @buildwithabhishekK"}
          </a>
        </div>
      </div>
    </section>
  );
}
