"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.error("GlobalError boundary caught:", error);
    }
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-900 p-6">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p className="text-sm text-gray-600">
            An unexpected error occurred while rendering this page.
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-gray-400">
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#2A9D8F] text-white text-sm font-semibold hover:bg-[#228A7C] transition-colors"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
