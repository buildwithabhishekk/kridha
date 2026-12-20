"use client";

import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { IntlClientProvider } from "@/components/layout/IntlClientProvider";
import { Toaster } from "sonner";
import { createQueryClient } from "@/lib/queryClient";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => createQueryClient());

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <QueryClientProvider client={queryClient}>
        <IntlClientProvider>
          {children}
          <Toaster
            position="bottom-center"
            richColors
            expand={false}
            visibleToasts={3}
            closeButton
            toastOptions={{
              style: {
                fontFamily: "var(--font-inter), var(--font-devanagari), sans-serif",
              },
              classNames: {
                toast: "rounded-xl shadow-md text-body-sm",
                title: "font-medium",
                actionButton: "font-medium text-label-sm",
              },
            }}
          />
        </IntlClientProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
