import Link from "next/link";
import { AuditlyLogo } from "@/components/branding/AuditlyLogo";

export function LandingFooter() {
  return (
    <footer className="border-t border-slate-200 pt-14 pb-10 mt-16">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-12">
          {/* Brand column */}
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-navy-600 flex items-center justify-center">
                <AuditlyLogo size={18} className="text-white" />
              </div>
              <span className="font-bold text-navy-600 text-base tracking-tight">Auditly</span>
            </div>
            <p className="mt-3.5 text-sm text-slate-500 leading-relaxed max-w-xs">
              Web-based qualifying exam checker for the BS Accountancy program of PUP
              Lopez Campus.
            </p>
          </div>

          {/* Product links */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-4">
              Product
            </h4>
            <ul className="flex flex-col gap-2.5" role="list">
              <li><a href="#features" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">Features</a></li>
              <li><a href="#how" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">How it works</a></li>
              <li><a href="#roles" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">Faculty Portal</a></li>
              <li><a href="#roles" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">Student Portal</a></li>
            </ul>
          </div>

          {/* Resources links */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-4">
              Resources
            </h4>
            <ul className="flex flex-col gap-2.5" role="list">
              <li><Link href="/login" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">Sign in</Link></li>
              <li><a href="#cta" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">Get started</a></li>
              <li><a href="#how" className="text-sm text-slate-500 hover:text-navy-600 transition-colors">Onboarding guide</a></li>
            </ul>
          </div>

          {/* Institution */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-4">
              Institution
            </h4>
            <ul className="flex flex-col gap-2.5" role="list">
              <li><span className="text-sm text-slate-500">PUP Lopez Campus</span></li>
              <li><span className="text-sm text-slate-500">BS Accountancy program</span></li>
              <li><span className="text-sm text-slate-500">Contact your IT administrator</span></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200 flex flex-col sm:flex-row justify-between gap-2 text-xs text-slate-400">
          <span>© 2026 Auditly · PUP Lopez Campus</span>
          <span>AY 2025–2026 · Semester 2</span>
        </div>
      </div>
    </footer>
  );
}
