"use client";

import { useRouter } from "next/navigation";
import { useLangStore } from "@/stores/langStore";

export function LanguageToggle() {
  const { lang, setLang } = useLangStore();
  const router = useRouter();

  const toggleLang = () => {
    const next = lang === "hi" ? "en" : "hi";
    setLang(next);
    document.cookie = `kridha_lang=${next}; path=/; max-age=31536000; SameSite=Lax`;
    router.refresh();
  };

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={lang === "hi" ? "Switch language to English" : "भाषा हिंदी में बदलें"}
      className="inline-flex items-center bg-kridha-secondary dark:bg-surface-dark rounded-pill px-2 py-1 gap-1 border border-border-DEFAULT dark:border-border-dark h-9 flex-shrink-0 transition-all duration-fast"
    >
      <span
        className={`text-xs transition-opacity duration-fast ${
          lang === "hi"
            ? "opacity-100 font-semibold text-kridha-primary"
            : "opacity-45 text-muted"
        }`}
      >
        हिं
      </span>
      <span className="text-muted-DEFAULT text-[10px]">|</span>
      <span
        className={`text-xs transition-opacity duration-fast ${
          lang === "en"
            ? "opacity-100 font-semibold text-kridha-primary"
            : "opacity-45 text-muted"
        }`}
      >
        EN
      </span>
    </button>
  );
}
