import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { AutoJoinInvite } from "./AutoJoinInvite";
import { RegisterForm } from "./RegisterForm";

export const runtime = "nodejs";

export default async function JoinClassPage({
  params,
}: {
  params: { token: string };
}) {
  const { token } = params;
  const now = new Date();

  const invite = await prisma.classInvite.findUnique({
    where: { token },
    include: { class: { include: { faculty: true } } },
  });

  const isActive =
    invite !== null &&
    invite.revokedAt === null &&
    (invite.expiresAt === null || invite.expiresAt > now);

  const user = await getCurrentUser();

  // Faculty/admin sees neutral message
  if (user && user.role !== "STUDENT") {
    return (
      <div className="space-y-3">
        <Wordmark />
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          This link is for students only.
        </p>
      </div>
    );
  }

  // Invalid invite
  if (!isActive) {
    return (
      <div className="space-y-4">
        <Wordmark />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
            This invite link is not valid.
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            It may have been revoked or never existed.
          </p>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Contact your faculty for a new link.
          </p>
        </div>
      </div>
    );
  }

  const className = invite!.class.name;
  const facultyName = `${invite!.class.faculty.firstName} ${invite!.class.faculty.lastName}`;

  // Logged-in student — auto-join
  if (user && user.role === "STUDENT") {
    return (
      <div className="space-y-4">
        <Wordmark />
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
            {className}
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Taught by {facultyName}
          </p>
        </div>
        <AutoJoinInvite token={token} />
      </div>
    );
  }

  // No session — registration form
  return (
    <div className="space-y-4">
      <Wordmark />
      <div>
        <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Join {className}
        </h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Taught by {facultyName}
        </p>
      </div>

      <p className="text-sm text-slate-600 dark:text-zinc-300">
        Create your student account to join this class.
      </p>

      <RegisterForm token={token} />

      <div className="pt-2 text-center">
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Already have an account?{" "}
          <Link
            href={`/login?next=${encodeURIComponent(`/join/class/${token}`)}`}
            className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Sign in and join this class
          </Link>
        </p>
      </div>
    </div>
  );
}

function Wordmark() {
  return (
    <p className="text-lg font-bold tracking-tight text-brand-600 dark:text-brand-400">
      Auditly
    </p>
  );
}
