/**
 * next-intl server request configuration.
 *
 * Security invariant (H8):
 * - Strictly allowlists `kridha_lang` to `"en" | "hi"` before dynamic JSON import,
 *   preventing cookie-driven path traversal or unhandled module-not-found crashes.
 */

import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

// Supported UI locales in Kridha.
export type SupportedLocale = "hi" | "en";

const SUPPORTED_LOCALES = new Set<SupportedLocale>(["hi", "en"]);

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const raw = cookieStore.get("kridha_lang")?.value;
  const locale: SupportedLocale =
    raw && SUPPORTED_LOCALES.has(raw as SupportedLocale)
      ? (raw as SupportedLocale)
      : "hi";

  const messages =
    locale === "en"
      ? (await import("./messages/en.json")).default
      : (await import("./messages/hi.json")).default;

  return {
    locale,
    messages,
    timeZone: "Asia/Kolkata",
  };
});
