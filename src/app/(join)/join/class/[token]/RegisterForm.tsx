"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const STUDENT_NUMBER_REGEX = /^\d{4}-\d{5}-[A-Z]{2}-\d$/;

function formatStudentNumber(raw: string): string {
  const digits = raw.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  let out = "";
  if (digits.length <= 4) {
    out = digits;
  } else if (digits.length <= 9) {
    out = `${digits.slice(0, 4)}-${digits.slice(4)}`;
  } else if (digits.length <= 11) {
    out = `${digits.slice(0, 4)}-${digits.slice(4, 9)}-${digits.slice(9)}`;
  } else {
    out = `${digits.slice(0, 4)}-${digits.slice(4, 9)}-${digits.slice(9, 11)}-${digits.slice(11, 12)}`;
  }
  return out;
}

interface RegisterFormProps {
  token: string;
}

type SubmitError =
  | "duplicate_email"
  | "duplicate_student_number"
  | "invalid_invite"
  | "generic";

const ERROR_MESSAGES: Record<SubmitError, string> = {
  duplicate_email:
    "An account with this email already exists. Sign in and join instead.",
  duplicate_student_number: "This student number is already registered.",
  invalid_invite: "This invite link is no longer valid.",
  generic: "Something went wrong. Please try again.",
};

export function RegisterForm({ token }: RegisterFormProps) {
  const router = useRouter();
  const [studentNumber, setStudentNumber] = useState("");
  const [yearLevel, setYearLevel] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const [loading, setLoading] = useState(false);

  function handleStudentNumberChange(e: React.ChangeEvent<HTMLInputElement>) {
    setStudentNumber(formatStudentNumber(e.target.value));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setClientError(null);
    setSubmitError(null);

    if (!STUDENT_NUMBER_REGEX.test(studentNumber)) {
      setClientError("Student number format: 2025-12345-LQ-0");
      return;
    }
    if (password !== confirmPassword) {
      setClientError("Passwords do not match.");
      return;
    }
    if (!firstName || !lastName || !email || !password || !yearLevel) {
      setClientError("All fields are required.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/invite/${token}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          studentNumber,
          yearLevel: Number(yearLevel),
          email,
          password,
          confirmPassword,
        }),
      });

      if (res.ok) {
        router.replace("/student/classes");
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (data.error === "duplicate_email") setSubmitError("duplicate_email");
      else if (data.error === "duplicate_student_number")
        setSubmitError("duplicate_student_number");
      else if (data.error === "invalid_invite")
        setSubmitError("invalid_invite");
      else setSubmitError("generic");
    } catch {
      setSubmitError("generic");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 mt-6">
      <div>
        <label className="form-label" htmlFor="studentNumber">
          Student #
        </label>
        <input
          id="studentNumber"
          type="text"
          value={studentNumber}
          onChange={handleStudentNumberChange}
          placeholder="2025-12345-LQ-0"
          maxLength={16}
          className="form-input mt-1 font-mono"
          required
        />
      </div>

      <div>
        <label className="form-label" htmlFor="yearLevel">
          Year Level
        </label>
        <input
          id="yearLevel"
          type="number"
          min={1}
          max={6}
          value={yearLevel}
          onChange={(e) => setYearLevel(e.target.value)}
          className="form-input mt-1"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="form-label" htmlFor="firstName">
            First Name
          </label>
          <input
            id="firstName"
            type="text"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className="form-input mt-1"
            required
          />
        </div>
        <div>
          <label className="form-label" htmlFor="lastName">
            Last Name
          </label>
          <input
            id="lastName"
            type="text"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className="form-input mt-1"
            required
          />
        </div>
      </div>

      <div>
        <label className="form-label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="form-input mt-1"
          required
        />
      </div>

      <div>
        <label className="form-label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="form-input mt-1"
          required
        />
      </div>

      <div>
        <label className="form-label" htmlFor="confirmPassword">
          Confirm Password
        </label>
        <input
          id="confirmPassword"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className="form-input mt-1"
          required
        />
      </div>

      <div className="pt-2">
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 active:bg-brand-800 disabled:opacity-60 transition-colors"
        >
          {loading ? "Creating account…" : "Create account and join"}
        </button>
      </div>

      {(clientError || submitError) && (
        <p className="text-sm text-red-600 dark:text-red-400">
          {clientError ?? (submitError ? ERROR_MESSAGES[submitError] : null)}
        </p>
      )}
    </form>
  );
}
