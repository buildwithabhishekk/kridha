"use client";

import { usePathname } from "next/navigation";

export function AuthMainWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isWide = pathname.startsWith("/seller-registration");

  return (
    <div
      className={`mx-auto w-full ${isWide ? "max-w-4xl" : "max-w-form"}`}
    >
      {children}
    </div>
  );
}
