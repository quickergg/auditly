// src/app/(auth)/login/page.tsx
import { Suspense } from "react";
import { LoginForm } from "./LoginForm";
import { AuditlyLogo } from "@/components/branding/AuditlyLogo";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex">
      {/* Left brand panel — hidden on mobile, visible md+ */}
      <div className="hidden md:flex md:w-2/5 bg-gradient-to-br from-brand-600 to-navy-600 flex-col items-center justify-center p-12 relative overflow-hidden">
        {/* Subtle diagonal pattern overlay */}
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage: "repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 0, transparent 50%)",
            backgroundSize: "20px 20px",
          }}
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-3xl bg-white/20 flex items-center justify-center mb-6">
            <AuditlyLogo size={48} className="text-white" />
          </div>
          <h1 className="display text-white tracking-tight">AUDITLY</h1>
          <p className="text-white/70 text-sm mt-2">Academic Audit Platform</p>
          <div className="mt-12 pt-12 border-t border-white/20 w-full">
            <p className="text-white/50 text-xs">
              Polytechnic University of the Philippines
            </p>
            <p className="text-white/40 text-xs mt-0.5">
              BSA Qualifying Exam Management System
            </p>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 bg-[--color-surface] flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          {/* Mobile brand (hidden on md+) */}
          <div className="text-center mb-8 md:hidden">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-600 text-white mb-4 shadow-lg">
              <AuditlyLogo size={32} className="text-white" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">AUDITLY</h1>
            <p className="text-sm text-slate-500 mt-1">Academic Audit Platform</p>
          </div>

          {/* Card */}
          <div className="bg-white rounded-2xl shadow-modal p-8">
            <h2 className="text-xl font-semibold text-navy-600 mb-6">Sign in to continue</h2>
            <Suspense
              fallback={
                <div className="space-y-4">
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                </div>
              }
            >
              <LoginForm />
            </Suspense>
          </div>

          <p className="text-center text-xs text-slate-400 mt-4">
            Demo:{" "}
            <span className="font-mono">faculty@auditly.local</span> /{" "}
            <span className="font-mono">password123</span>
          </p>
        </div>
      </div>
    </main>
  );
}
