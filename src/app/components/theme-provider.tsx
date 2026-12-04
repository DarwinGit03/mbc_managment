"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

type Theme = "light" | "dark";

const themes: { value: Theme; label: string; description: string }[] = [
  {
    value: "light",
    label: "Light",
    description: "A clean, bright workspace with calm blue details.",
  },
  {
    value: "dark",
    label: "Dark",
    description: "Soft slate surfaces with comfortable text contrast.",
  },
];

const STORAGE_KEY = "mbc-theme";
const listeners = new Set<() => void>();

function getThemeSnapshot(): Theme {
  try {
    const savedTheme = window.localStorage.getItem(STORAGE_KEY);
    // Keep dark-mode choices from earlier versions; the former blue theme maps to Light.
    if (savedTheme === "dark" || savedTheme === "soft-dark") return "dark";
    return "light";
  } catch {
    return "light";
  }
}

function getServerThemeSnapshot(): Theme {
  return "light";
}

function subscribeToTheme(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getServerThemeSnapshot);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function notifyThemeChange() {
    listeners.forEach((listener) => listener());
  }

  function selectTheme(nextTheme: Theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, nextTheme);
    } catch {
      // The current page still changes theme when browser storage is unavailable.
    }

    notifyThemeChange();
    setIsOpen(false);
  }

  return (
    <>
      {children}
      <div className="theme-switcher fixed bottom-5 right-5 z-10">
        {isOpen && (
          <section
            aria-label="Choose an appearance theme"
            className="theme-menu absolute bottom-full right-0 mb-3 w-[min(19rem,calc(100vw-2.5rem))] rounded-2xl border p-2 shadow-2xl"
            role="dialog"
          >
            <p className="px-3 pb-2 pt-2 text-xs font-semibold uppercase tracking-[0.14em] opacity-70">
              Appearance
            </p>
            <div className="space-y-1" role="group" aria-label="Themes">
              {themes.map((option) => (
                <button
                  aria-pressed={theme === option.value}
                  className={`theme-option flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${theme === option.value ? "is-selected" : ""}`}
                  key={option.value}
                  onClick={() => selectTheme(option.value)}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`theme-swatch mt-0.5 grid size-5 shrink-0 place-items-center rounded-full theme-swatch-${option.value}`}
                  >
                    {theme === option.value && (
                      <svg className="size-3" fill="none" viewBox="0 0 16 16">
                        <path
                          d="m3.5 8 3 3 6-6"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                        />
                      </svg>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{option.label}</span>
                    <span className="mt-0.5 block text-xs leading-5 opacity-70">
                      {option.description}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        <button
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="theme-toggle inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold shadow-lg transition hover:-translate-y-0.5 focus:outline-none focus:ring-4"
          onClick={() => setIsOpen((open) => !open)}
          type="button"
        >
          <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.7" />
            <path
              d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.7"
            />
          </svg>
          <span>Appearance: {themes.find((option) => option.value === theme)?.label}</span>
        </button>
      </div>
    </>
  );
}
