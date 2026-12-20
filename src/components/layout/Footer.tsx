"use client";

import Link from "next/link";
import Image from "next/image";
import { ShieldCheck, BadgeCheck, Lock } from "lucide-react";
import { useLangStore } from "@/stores/langStore";

const CREATOR_LINKS = [
  {
    label: "GitHub",
    href: "https://github.com/buildwithabhishekk",
    external: true,
  },
  {
    label: "Portfolio",
    href: "https://buildwithabhishekk.vercel.app/",
    external: true,
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/abhishekkumar878/",
    external: true,
  },
  {
    label: "Email",
    href: "mailto:buildwithabhishek.k@gmail.com",
    external: false,
  },
];

export function Footer() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const platformLinks = [
    { label: hi ? "उत्पाद देखें" : "Browse Products", href: "/products" },
    {
      label: hi ? "विक्रेता बनें" : "Become a Seller",
      href: "/seller-registration",
    },
    { label: hi ? "मेरे ऑर्डर" : "My Orders", href: "/profile/orders" },
    { label: hi ? "सिस्टम स्टेटस" : "System Health", href: "/health" },
  ];

  const projectLinks = [
    { label: hi ? "इंजीनियरिंग" : "Engineering", href: "/engineering" },
    { label: hi ? "हमारी कहानी" : "Our Story", href: "/our-story" },
    { label: hi ? "सहायता व प्रश्न" : "Help & FAQs", href: "/support" },
  ];

  const trustStrip = [
    {
      icon: Lock,
      label: hi
        ? "Razorpay द्वारा सुरक्षित भुगतान"
        : "Secure Payments via Razorpay",
    },
    {
      icon: BadgeCheck,
      label: hi ? "सत्यापित स्थानीय सप्लायर" : "Verified Local Suppliers",
    },
    {
      icon: ShieldCheck,
      label: hi ? "सर्वर-सत्यापित लेनदेन" : "Server-Verified Transactions",
    },
  ];

  return (
    <footer className="bg-background-dark dark:bg-[#080909] border-t border-border-dark">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-12 pb-8">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 lg:gap-10">
          {/* Col 1 — Brand */}
          <div className="col-span-2 sm:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2 mb-3">
              <Image
                src="/images/kridha_logo_footer.png"
                alt="Kridha"
                height={32}
                width={120}
              />
            </Link>
            <p className="text-label-sm text-muted-dark leading-relaxed max-w-[220px]">
              {hi
                ? "किराना दुकानदारों और स्थानीय थोक सप्लायर्स के लिए भरोसेमंद सेल्फ-पिकअप मार्केटप्लेस।"
                : "Hyperlocal B2B + B2C self-pickup marketplace for kirana owners and trusted local suppliers."}
            </p>
          </div>

          {/* Col 2 — Platform */}
          <div>
            <p className="text-[10px] font-bold text-muted-dark uppercase tracking-widest mb-4">
              {hi ? "प्लेटफॉर्म" : "Platform"}
            </p>
            <ul className="flex flex-col gap-2.5">
              {platformLinks.map(({ label, href }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-label-sm text-text-dark/80 hover:text-kridha-primary transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3 — Project */}
          <div>
            <p className="text-[10px] font-bold text-muted-dark uppercase tracking-widest mb-4">
              {hi ? "प्रोजेक्ट" : "Project"}
            </p>
            <ul className="flex flex-col gap-2.5">
              {projectLinks.map(({ label, href }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-label-sm text-text-dark/80 hover:text-kridha-primary transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4 — Built By */}
          <div>
            <p className="text-[10px] font-bold text-muted-dark uppercase tracking-widest mb-4">
              @buildwithabhishekK
            </p>
            <ul className="flex flex-col gap-2.5">
              {CREATOR_LINKS.map(({ label, href, external }) => (
                <li key={label}>
                  <a
                    href={href}
                    target={external ? "_blank" : undefined}
                    rel={external ? "noopener noreferrer" : undefined}
                    className="text-label-sm text-text-dark/80 hover:text-kridha-primary transition-colors"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Trust strip */}
        <div className="mt-8 pt-6 border-t border-border-dark flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          {trustStrip.map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-1.5">
              <Icon className="w-3.5 h-3.5 text-kridha-primary flex-shrink-0" />
              <span className="text-label-sm text-muted-dark">{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-border-dark">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-label-sm text-muted-dark">
            © {new Date().getFullYear()} Kridha ·{" "}
            {hi ? "निर्माता " : "Built by "}
            <a
              href="https://buildwithabhishekk.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-kridha-primary hover:underline"
            >
              @buildwithabhishekK
            </a>
          </p>
          <span className="text-label-sm text-muted-dark">
            {hi ? "भारत में निर्मित" : "Made in India"}
          </span>
        </div>
      </div>
    </footer>
  );
}
