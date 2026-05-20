import { Suspense } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="text-xl font-semibold">AUDITLY</h1>
          <p className="text-sm text-slate-500">Sign in to continue.</p>
        </CardHeader>
        <CardBody>
          <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
            <LoginForm />
          </Suspense>
          <p className="mt-4 text-xs text-slate-500">
            Try <code>faculty@auditly.local</code> / <code>password123</code>
          </p>
        </CardBody>
      </Card>
    </main>
  );
}
