"use client";
import { useTheme } from "./ThemeProvider";

/** Icon-only button variant (used when space is tight) */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-white/10 ${className}`}
      title={theme === "dark" ? "Light mode" : "Dark mode"}
    >
      {theme === "dark" ? (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="5" strokeWidth="1.8"/>
          <line x1="12" y1="1" x2="12" y2="3" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="12" y1="21" x2="12" y2="23" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="1" y1="12" x2="3" y2="12" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="21" y1="12" x2="23" y2="12" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" strokeWidth="1.8" strokeLinecap="round"/>
          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" strokeWidth="1.8" strokeLinecap="round"/>
        </svg>
      ) : (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
    </button>
  );
}

/** Labeled row variant: "Dark Mode" label + pill toggle switch */
export function ThemeSwitchRow() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  return (
    <button
      role="switch"
      aria-checked={isDark}
      onClick={toggleTheme}
      className="flex items-center justify-between w-full px-3 py-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        {isDark ? (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="5" strokeWidth="1.8"/>
            <line x1="12" y1="1" x2="12" y2="3" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="12" y1="21" x2="12" y2="23" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="1" y1="12" x2="3" y2="12" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="21" y1="12" x2="23" y2="12" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" strokeWidth="1.8" strokeLinecap="round"/>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" strokeWidth="1.8" strokeLinecap="round"/>
          </svg>
        ) : (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        )}
        Dark Mode
      </span>
      {/* Pill toggle */}
      <span
        className={[
          "relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200",
          isDark ? "bg-brand-600" : "bg-slate-200 dark:bg-slate-700",
        ].join(" ")}
      >
        <span
          className={[
            "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200",
            isDark ? "translate-x-4" : "translate-x-0",
          ].join(" ")}
        />
      </span>
    </button>
  );
}
