import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-[#F0F4FA] flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* Brand mark */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-600 text-white font-bold text-2xl mb-4 shadow-lg">
            A
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">AUDITLY</h1>
          <p className="text-sm text-slate-500 mt-1">Academic examination management</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-card p-8">
          <h2 className="text-base font-semibold text-slate-800 mb-6">Sign in to continue</h2>
          <Suspense fallback={<div className="space-y-4"><div className="h-10 bg-slate-100 rounded-lg animate-pulse" /><div className="h-10 bg-slate-100 rounded-lg animate-pulse" /></div>}>
            <LoginForm />
          </Suspense>
        </div>

        {/* Demo credentials */}
        <p className="text-center text-xs text-slate-400 mt-4">
          Demo: <span className="font-mono">faculty@auditly.local</span> / <span className="font-mono">password123</span>
        </p>
      </div>
    </main>
  );
}
