"use client";

import Link from "next/link";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { MessageCircleQuestion, Mail } from "lucide-react";

const FAQS = [
  {
    id: "q1",
    question: "How does Kridha work?",
    answer:
      "Browse nearby verified suppliers, pick your pickup window and date, and pay a small advance online to reserve stock. Visit the store, inspect the goods, pay the remaining balance via Razorpay payment link, and share your 4-digit OTP to complete pickup.",
  },
  {
    id: "q2",
    question: "Is my payment secure?",
    answer:
      "Yes. All advance and remaining payments run through Razorpay with server-side HMAC-SHA256 signature verification, amount/currency validation, and idempotent webhook reconciliation.",
  },
  {
    id: "q3",
    question: "How are sellers verified?",
    answer:
      "Every seller submits PAN, bank details (stored AES-256-GCM encrypted at rest), and store address for admin KYC review before they can list products.",
  },
  {
    id: "q4",
    question: "What if the goods do not match what was listed?",
    answer:
      "Because you pay only a small booking advance online and inspect the goods in person before paying the balance, you retain full leverage at pickup.",
  },
  {
    id: "q5",
    question: "Can I cancel my order?",
    answer:
      "Orders in PENDING or CONFIRMED state can be cancelled before pickup. Cancelling 24h+ ahead qualifies for a 100% advance refund; 2–24h ahead qualifies for 50%; seller cancellations always refund 100%.",
  },
  {
    id: "q6",
    question: "Which cities are supported?",
    answer:
      "Kridha focuses on Tier-2/3 Eastern Uttar Pradesh clusters (Gorakhpur, Deoria, Pipraich, Sahjanwa, and nearby mandis) using PostGIS radius search.",
  },
];

export function KridhaFAQ() {
  return (
    <section className="py-16 bg-background-DEFAULT dark:bg-background-dark">
      <div className="max-w-2xl mx-auto px-4 sm:px-6">
        <div className="text-center mb-10">
          <p className="text-xs font-semibold text-kridha-primary tracking-widest uppercase mb-2">
            Common Questions
          </p>
          <h2 className="text-h2 font-bold text-[var(--color-text)] mb-3">
            Everything you need to know
          </h2>
          <p className="text-body-sm text-muted-DEFAULT dark:text-muted-dark">
            Can&apos;t find your answer?{" "}
            <Link
              href="/support"
              className="text-kridha-primary font-semibold hover:underline"
            >
              Visit Help Centre
            </Link>{" "}
            or email us directly.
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
                  {faq.question}
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-4 pl-7">
                <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                  {faq.answer}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-3 p-5 rounded-xl bg-kridha-secondary/50 dark:bg-kridha-primary/10 border border-kridha-primary/20">
          <p className="text-label-sm text-[var(--color-text)] font-medium">
            Have a question or feedback on Kridha?
          </p>
          <a
            href="mailto:buildwithabhishek.k@gmail.com"
            className="inline-flex items-center gap-2 px-4 py-2 bg-kridha-primary text-white font-semibold text-label-sm rounded-lg hover:bg-kridha-primary-hover transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            Email @buildwithabhishekK
          </a>
        </div>
      </div>
    </section>
  );
}
