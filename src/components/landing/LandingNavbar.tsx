"use client";

import { useState } from "react";
import Link from "next/link";
import { AuditlyLogo } from "@/components/branding/AuditlyLogo";

export function LandingNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-navy-600 flex items-center justify-center">
            <AuditlyLogo size={18} className="text-white" />
          </div>
          <span className="font-bold text-navy-600 text-lg tracking-tight">Auditly</span>
        </div>

        {/* Desktop nav links */}
        <nav className="hidden md:flex items-center gap-8" aria-label="Main navigation">
          <a href="#features" className="text-sm font-semibold text-slate-500 hover:text-navy-600 transition-colors">
            Features
          </a>
          <a href="#how" className="text-sm font-semibold text-slate-500 hover:text-navy-600 transition-colors">
            How it works
          </a>
          <a href="#roles" className="text-sm font-semibold text-slate-500 hover:text-navy-600 transition-colors">
            For Faculty &amp; Students
          </a>
        </nav>

        {/* Desktop CTAs */}
        <div className="hidden md:flex items-center gap-3">
          <Link
            href="/login"
            className="text-sm font-semibold text-navy-600 hover:text-navy-700 transition-colors"
          >
            Sign in
          </Link>
          <a
            href="#cta"
            className="inline-flex items-center gap-2 bg-navy-600 text-white text-sm font-bold px-4 py-2.5 rounded-xl hover:bg-navy-700 transition-colors"
          >
            Get started
            <svg
              width="14" height="14" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </a>
        </div>

        {/* Mobile hamburger */}
        <button
          className="md:hidden p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-600"
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation"
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          <svg
            width="20" height="20" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round"
            aria-hidden="true"
          >
            {mobileOpen ? (
              <>
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </>
            ) : (
              <>
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Mobile dropdown */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 flex flex-col gap-4">
          <a
            href="#features"
            className="text-sm font-semibold text-slate-600 hover:text-navy-600"
            onClick={() => setMobileOpen(false)}
          >
            Features
          </a>
          <a
            href="#how"
            className="text-sm font-semibold text-slate-600 hover:text-navy-600"
            onClick={() => setMobileOpen(false)}
          >
            How it works
          </a>
          <a
            href="#roles"
            className="text-sm font-semibold text-slate-600 hover:text-navy-600"
            onClick={() => setMobileOpen(false)}
          >
            For Faculty &amp; Students
          </a>
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
            <Link href="/login" className="text-sm font-semibold text-navy-600">
              Sign in
            </Link>
            <a
              href="#cta"
              className="inline-flex items-center justify-center gap-2 bg-navy-600 text-white text-sm font-bold px-4 py-2.5 rounded-xl"
              onClick={() => setMobileOpen(false)}
            >
              Get started
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
