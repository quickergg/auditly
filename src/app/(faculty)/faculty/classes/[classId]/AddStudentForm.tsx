"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function AddStudentForm({
  classId,
  onSuccess,
}: {
  classId: string;
  onSuccess?: (name: string) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: "", lastName: "", studentNumber: "",
    yearLevel: "4", email: "", password: "password123",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function set(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch(`/api/classes/${classId}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    const name = `${form.lastName}, ${form.firstName}`;
    setForm({ ...form, firstName: "", lastName: "", studentNumber: "", email: "" });
    if (onSuccess) {
      onSuccess(name);
    } else {
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="grid sm:grid-cols-6 gap-3 items-end">
      <div>
        <Label htmlFor="sn">Student #</Label>
        <Input id="sn" value={form.studentNumber} onChange={set("studentNumber")} required />
      </div>
      <div>
        <Label htmlFor="fn">First name</Label>
        <Input id="fn" value={form.firstName} onChange={set("firstName")} required />
      </div>
      <div>
        <Label htmlFor="ln">Last name</Label>
        <Input id="ln" value={form.lastName} onChange={set("lastName")} required />
      </div>
      <div>
        <Label htmlFor="yl">Year</Label>
        <Input id="yl" type="number" min={1} max={6} value={form.yearLevel} onChange={set("yearLevel")} required />
      </div>
      <div>
        <Label htmlFor="em">Email</Label>
        <Input id="em" type="email" value={form.email} onChange={set("email")} required />
      </div>
      <div>
        <Label htmlFor="pw">Password</Label>
        <Input id="pw" type="password" value={form.password} onChange={set("password")} required />
      </div>
      <div className="sm:col-span-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add student"}</Button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
