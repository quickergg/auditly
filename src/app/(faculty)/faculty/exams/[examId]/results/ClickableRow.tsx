"use client";

import { useRouter } from "next/navigation";
import { TR } from "@/components/ui/Table";
import type { ReactNode } from "react";

export function ClickableRow({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <TR onClick={() => router.push(href)} className="cursor-pointer">
      {children}
    </TR>
  );
}
