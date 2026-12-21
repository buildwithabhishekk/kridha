"use client";

import Link from "next/link";
import Image from "next/image";
import { ShieldCheck, BadgeCheck, Lock, Globe, Mail } from "lucide-react";
import { useLangStore } from "@/stores/langStore";

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
    </svg>
  );
}

const SOCIAL_ICONS = [
  {
    label: "GitHub",
    href: "https://github.com/buildwithabhishekk",
    external: true,
    icon: GitHubIcon,
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/abhishekkumar878/",
    external: true,
    icon: LinkedInIcon,
  },
  {
    label: "Portfolio",
    href: "https://buildwithabhishekk.vercel.app/",
    external: true,
    icon: Globe,
  },
  {
    label: "Email",
    href: "mailto:buildwithabhishek.k@gmail.com",
    external: false,
    icon: Mail,
  },
];

export function Footer() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  // Clean public links only — omits routes already accessible inside Buyer/Seller Dashboards
  const exploreLinks = [
    { label: hi ? "सामान देखें" : "Browse Products", href: "/products" },
    { label: hi ? "हमारी कहानी" : "Our Story", href: "/our-story" },
    { label: hi ? "मदद व सवाल" : "Help & FAQs", href: "/support" },
    { label: hi ? "सिस्टम स्टेटस" : "System Health", href: "/health" },
  ];

  const trustStrip = [
    {
      icon: Lock,
      label: hi
        ? "Razorpay से सुरक्षित पेमेंट"
        : "Secure Payments via Razorpay",
    },
    {
      icon: BadgeCheck,
      label: hi ? "वेरिफाइड स्थानीय दुकानदार" : "Verified Local Suppliers",
    },
    {
      icon: ShieldCheck,
      label: hi ? "हर लेनदेन सर्वर से वेरिफाइड" : "Server-Verified Transactions",
    },
  ];

  return (
    <footer className="bg-[var(--color-surface)] dark:bg-surface-dark border-t border-border-DEFAULT dark:border-border-dark text-[var(--color-text)]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 pb-6">
        <div className="flex flex-col items-center text-center md:flex-row md:items-start md:text-left md:justify-between gap-8">
          {/* Brand + Description */}
          <div className="max-w-xs flex flex-col items-center md:items-start">
            <Link href="/" className="inline-flex items-center gap-2.5 mb-3">
              <Image
                src="/images/kridha_logo_nav.png"
                alt="Kridha"
                height={32}
                width={32}
              />
              <span className="text-lg font-bold text-kridha-primary tracking-tight">
                Kridha
              </span>
            </Link>
            <p className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
              {hi
                ? "किराना दुकानदारों और स्थानीय थोक सप्लायर्स के लिए भरोसेमंद सेल्फ-पिकअप मार्केटप्लेस।"
                : "Hyperlocal B2B + B2C self-pickup marketplace for kirana owners and trusted local suppliers."}
            </p>
          </div>

          {/* Explore Links */}
          <div className="flex flex-col items-center md:items-start">
            <p className="text-[11px] font-bold text-muted-DEFAULT dark:text-muted-dark uppercase tracking-wider mb-3">
              {hi ? "जानकारी" : "Explore"}
            </p>
            <ul className="flex flex-wrap items-center justify-center md:justify-start gap-x-6 gap-y-2.5">
              {exploreLinks.map(({ label, href }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-sm text-[var(--color-text)]/80 hover:text-kridha-primary transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Creator Icon Buttons — horizontally centered on mobile, right/left aligned on md+ */}
          <div className="flex flex-col items-center md:items-start">
            <p className="text-[11px] font-bold text-muted-DEFAULT dark:text-muted-dark uppercase tracking-wider mb-3">
              @buildwithabhishekK
            </p>
            <div className="flex items-center justify-center md:justify-start gap-2.5">
              {SOCIAL_ICONS.map(({ label, href, external, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  aria-label={label}
                  title={label}
                  className="w-9 h-9 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark text-muted-DEFAULT dark:text-muted-dark hover:text-kridha-primary hover:border-kridha-primary flex items-center justify-center transition-colors"
                >
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Trust strip */}
        <div className="mt-8 pt-5 border-t border-border-DEFAULT dark:border-border-dark flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          {trustStrip.map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-1.5">
              <Icon className="w-3.5 h-3.5 text-kridha-primary flex-shrink-0" />
              <span className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT/60 dark:bg-background-dark/50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-DEFAULT dark:text-muted-dark">
          <p>
            © {new Date().getFullYear()} Kridha ·{" "}
            {hi ? "बनाया गया · " : "Built by "}
            <a
              href="https://buildwithabhishekk.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-kridha-primary font-medium hover:underline"
            >
              @buildwithabhishekK
            </a>
          </p>
          <span>{hi ? "भारत में निर्मित" : "Made in India"}</span>
        </div>
      </div>
    </footer>
  );
}
