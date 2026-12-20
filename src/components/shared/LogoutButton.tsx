/**
 * Centered logout confirmation modal & sidebar trigger (`LogoutButton`).
 * Shared across Navbar, Buyer Dashboard, and Seller Dashboard to prevent accidental logouts.
 */

"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { LogOut, X, AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AUTH_QUERY_KEY } from "@/hooks/useAuth";
import { stopTokenRefresher } from "@/lib/tokenRefresher";
import { useLangStore } from "@/stores/langStore";

interface LogoutConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLoggedOut?: () => void;
}

export function LogoutConfirmModal({
  open,
  onOpenChange,
  onLoggedOut,
}: LogoutConfirmModalProps) {
  const { lang } = useLangStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirmLogout() {
    setSubmitting(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      }).catch(() => {});

      stopTokenRefresher();
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.clear();
      onOpenChange(false);
      onLoggedOut?.();
      router.replace("/");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/55 backdrop-blur-xs z-50" />
        <Dialog.Content className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl shadow-2xl p-6 w-[92vw] max-w-sm z-50">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <Dialog.Title className="text-base font-bold text-[var(--color-text)]">
                {lang === "hi" ? "लॉगआउट की पुष्टि करें" : "Confirm Logout"}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={lang === "hi" ? "बंद करें" : "Close"}
                className="p-1.5 rounded-lg text-muted-DEFAULT hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Description className="text-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed mb-6">
            {lang === "hi"
              ? "क्या आप वाकई अपने खाते से लॉगआउट करना चाहते हैं? दोबारा ऑर्डर या कार्ट देखने के लिए आपको फिर से लॉगिन करना होगा।"
              : "Are you sure you want to log out of your account? You will need to log in again to access your cart or orders."}
          </Dialog.Description>

          <div className="flex items-center gap-3">
            <Dialog.Close asChild>
              <button
                type="button"
                disabled={submitting}
                className="flex-1 px-4 py-2.5 rounded-xl border border-border-DEFAULT dark:border-border-dark text-sm font-semibold text-[var(--color-text)] hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
              >
                {lang === "hi" ? "रद्द करें" : "Cancel"}
              </button>
            </Dialog.Close>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirmLogout()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <LogOut className="w-4 h-4" />
              {submitting
                ? lang === "hi"
                  ? "लॉगआउट हो रहा है..."
                  : "Logging out..."
                : lang === "hi"
                  ? "हाँ, लॉगआउट करें"
                  : "Yes, Logout"}
            </button>
          </div>
        </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>
  );
}

export function LogoutButton() {
  const { lang } = useLangStore();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-body-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/25 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        {lang === "hi" ? "लॉगआउट" : "Logout"}
      </button>
      <LogoutConfirmModal open={open} onOpenChange={setOpen} />
    </>
  );
}
