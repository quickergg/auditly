# Auditly UI/UX Modernization — Phase 1: Design System Foundation

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete Auditly design token system, sidebar shell, and upgraded component library that every subsequent phase builds on.

**Architecture:** Token-first — tailwind.config.ts is the source of truth for all brand colors and shadows; globals.css exposes the same key values as CSS custom properties for runtime use. New components (StatCard, FormField, EmptyState, AppShell, Sidebar) are added without removing old ones until layouts are switched. Zero breaking changes to existing component props APIs.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Tailwind CSS 3.4, Vitest 1.6, clsx

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `tailwind.config.ts` | Modify | Brand color palette, shadow scale, border radius |
| `src/app/globals.css` | Modify | CSS custom properties, keyframes, motion tokens, typography utilities |
| `src/components/ui/Button.tsx` | Modify | Brand color swap, press feedback, `outline-brand` + `xs` variants |
| `src/components/ui/Badge.tsx` | Modify | Semantic token remap, dot variant, gold variant |
| `src/components/ui/Input.tsx` | Modify | Brand focus ring, hover border, icon slots |
| `src/components/ui/Card.tsx` | Modify | Border, hover lift, `hoverable` prop, `CardFooter` |
| `src/components/ui/Table.tsx` | Modify | Contained wrapper, hover rows, rank styling, `density` prop |
| `src/components/ui/Skeleton.tsx` | Modify | Add `StatCardSkeleton`, `TableRowSkeleton`, `CardSkeleton` |
| `src/components/ui/FormField.tsx` | Create | Label + Input + error message wrapper |
| `src/components/ui/StatCard.tsx` | Create | Dashboard metric card with icon, counter, trend, hero variant |
| `src/components/EmptyState.tsx` | Create | Unified empty state component |
| `src/hooks/useCounter.ts` | Create | Animated counter logic for StatCard |
| `src/hooks/useFocusTrap.ts` | Create | Keyboard focus trap for drawer/modal |
| `src/hooks/useSidebarSwipe.ts` | Create | Touch swipe-to-close gesture |
| `src/lib/nav-config.ts` | Create | Nav group definitions per role |
| `src/components/Sidebar.tsx` | Create | Grouped nav, collapsed mode, tooltips, user block |
| `src/components/AppShell.tsx` | Create | Full layout shell — sidebar + content, responsive, role-aware |
| `src/components/AccountMenu.tsx` | Modify | Brand color swap (indigo → brand/navy) |
| `src/components/NotificationBell.tsx` | Modify | Brand color swap |
| `src/app/(faculty)/faculty/layout.tsx` | Modify | Switch to AppShell |
| `src/app/(admin)/admin/layout.tsx` | Modify | Switch to AppShell |
| `src/app/(student)/student/layout.tsx` | Modify | Switch to AppShell |
| `vitest.config.ts` | Create | Vitest node environment config |
| `src/lib/__tests__/nav-config.test.ts` | Create | Nav config unit tests |
| `src/hooks/__tests__/useCounter.test.ts` | Create | Counter hook unit tests |

---

## Task 1: Vitest config + update tailwind.config.ts

**Files:**
- Create: `vitest.config.ts`
- Modify: `tailwind.config.ts`

- [ ] **Step 1: Create vitest config**

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
  },
});
```

- [ ] **Step 2: Replace tailwind.config.ts**

```ts
// tailwind.config.ts
import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#FDF2F2",
          100: "#FBE8E8",
          200: "#F5C6C6",
          300: "#D97070",
          400: "#A30000",
          500: "#8A0000",
          600: "#800000",
          700: "#660000",
          800: "#4D0000",
          900: "#330000",
        },
        navy: {
          50:  "#EEF1F7",
          100: "#D6DDF0",
          300: "#5B74B8",
          500: "#2D4A8A",
          600: "#1A2B4C",
          700: "#142240",
          900: "#0A1120",
        },
        gold: {
          300: "#E8CC6B",
          400: "#D4AF37",
        },
      },
      boxShadow: {
        xs:           "0 1px 2px rgba(0,0,0,0.05)",
        card:         "0 1px 3px rgba(0,0,0,0.06), 0 4px 16px rgba(0,0,0,0.05)",
        "card-hover": "0 4px 12px rgba(0,0,0,0.08), 0 8px 20px rgba(0,0,0,0.10)",
        sidebar:      "2px 0 12px rgba(0,0,0,0.06)",
        dropdown:     "0 4px 6px rgba(0,0,0,0.04), 0 10px 24px rgba(0,0,0,0.08)",
        modal:        "0 20px 60px rgba(0,0,0,0.15), 0 8px 24px rgba(0,0,0,0.10)",
      },
      borderRadius: {
        "2xl": "16px",
        "3xl": "20px",
      },
    },
  },
  plugins: [],
};

export default config;
```

- [ ] **Step 3: Verify build compiles**

```bash
cd "K:\Capstone-Project\auditly-project" && npm run build
```

Expected: Build succeeds (pages still use indigo — that's fine, we're replacing it per-component in later tasks).

- [ ] **Step 4: Commit**

```bash
git add vitest.config.ts tailwind.config.ts
git commit -m "chore: add vitest config and replace tailwind tokens with Auditly brand palette"
```

---

## Task 2: Update globals.css

**Files:**
- Modify: `src/app/globals.css`

- [ ] **Step 1: Replace globals.css entirely**

```css
/* src/app/globals.css */
@tailwind base;
@tailwind components;
@tailwind utilities;

/* ── CSS Custom Properties ─────────────────────────────────── */
:root {
  color-scheme: light;

  /* Surface layer — runtime-switchable */
  --color-surface:        #F8FAFC;
  --color-surface-card:   #FFFFFF;
  --color-border:         #E2E8F0;
  --color-border-subtle:  #F1F5F9;
  --color-text-primary:   #0F172A;
  --color-text-secondary: #475569;
  --color-text-muted:     #94A3B8;

  /* Semantic state */
  --color-success: #10B981;
  --color-warning: #F59E0B;
  --color-danger:  #EF4444;
  --color-info:    #2D4A8A;
  --color-neutral: #64748B;

  /* Motion */
  --duration-fast:    120ms;
  --duration-base:    200ms;
  --duration-slow:    350ms;
  --duration-counter: 800ms;
  --ease-out:         cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in-out:      cubic-bezier(0.4, 0, 0.2, 1);
}

/* ── Base ──────────────────────────────────────────────────── */
html {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

body {
  @apply text-slate-900;
  background-color: var(--color-surface);
}

/* ── Scrollbar ─────────────────────────────────────────────── */
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { @apply bg-slate-300 rounded-full; }
::-webkit-scrollbar-thumb:hover { @apply bg-slate-400; }

/* ── Keyframes ─────────────────────────────────────────────── */
@keyframes modal-in {
  from { opacity: 0; transform: scale(0.97) translateY(4px); }
  to   { opacity: 1; transform: scale(1) translateY(0); }
}

@keyframes fade-up {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes counter-in {
  from { opacity: 0; transform: scale(0.95); }
  to   { opacity: 1; transform: scale(1); }
}

@keyframes bar-grow {
  from { width: 0%; }
  /* target width set via inline --bar-target-width CSS var */
}

/* ── Animation utilities ───────────────────────────────────── */
.animate-in        { animation: modal-in  var(--duration-slow) var(--ease-out) both; }
.animate-fade-up   { animation: fade-up   var(--duration-slow) var(--ease-out) both; }
.animate-counter-in { animation: counter-in var(--duration-base) var(--ease-out) both; }

/* ── Reduced motion ────────────────────────────────────────── */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration:       0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration:      0.01ms !important;
  }
}

/* ── Typography utilities ──────────────────────────────────── */
@layer components {
  .display        { @apply text-3xl font-bold tracking-tight; }
  .page-title     { @apply text-2xl font-semibold tracking-tight text-slate-900; }
  .section-title  { @apply text-lg font-semibold text-slate-800; }
  .card-title     { @apply text-xs font-semibold text-slate-500 uppercase tracking-wide; }
  .metric-value   { @apply text-3xl font-bold text-slate-900 tabular-nums; }
  .metric-hero    { @apply text-4xl font-bold tabular-nums; }
  .body-text      { @apply text-sm text-slate-600 leading-relaxed; }
  .caption-text   { @apply text-xs text-slate-400; }
  .mono-label     { @apply font-mono text-xs; }
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/globals.css
git commit -m "feat: add CSS custom properties, motion tokens, and keyframes to globals"
```

---

## Task 3: Update Button component

**Files:**
- Modify: `src/components/ui/Button.tsx`

- [ ] **Step 1: Replace Button.tsx**

```tsx
// src/components/ui/Button.tsx
"use client";
import { ButtonHTMLAttributes, forwardRef } from "react";
import { clsx } from "clsx";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline-brand";
type Size    = "xs" | "sm" | "md";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

const variants: Record<Variant, string> = {
  primary:
    "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 focus:ring-brand-500 shadow-xs",
  secondary:
    "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 focus:ring-slate-400 shadow-xs",
  ghost:
    "bg-transparent text-slate-600 hover:bg-slate-100 focus:ring-slate-400",
  danger:
    "bg-red-600 text-white hover:bg-red-700 active:bg-red-800 focus:ring-red-500 shadow-xs",
  "outline-brand":
    "border-2 border-brand-600 text-brand-600 hover:bg-brand-50 focus:ring-brand-500",
};

const sizes: Record<Size, string> = {
  xs: "px-2.5 py-1 text-xs font-medium",
  sm: "px-3 py-1.5 text-xs font-medium",
  md: "px-4 py-2 text-sm font-medium",
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { className, variant = "primary", size = "md", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      className={clsx(
        "inline-flex items-center justify-center rounded-lg transition-all",
        "focus:outline-none focus:ring-2 focus:ring-offset-1",
        "disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none",
        "active:scale-[0.98]",
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    />
  );
});
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds. All existing `<Button>` usages continue working — no API change.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/Button.tsx
git commit -m "feat: update Button with brand colors, press feedback, outline-brand and xs variants"
```

---

## Task 4: Update Badge component

**Files:**
- Modify: `src/components/ui/Badge.tsx`

- [ ] **Step 1: Replace Badge.tsx**

```tsx
// src/components/ui/Badge.tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

type BadgeVariant =
  | "default"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "gold"
  | "draft"
  | "published"
  | "closed";

const variants: Record<BadgeVariant, string> = {
  default:   "bg-slate-100 text-slate-600",
  success:   "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
  warning:   "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  danger:    "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200",
  info:      "bg-navy-50 text-navy-600 ring-1 ring-inset ring-navy-100",
  gold:      "bg-gold-300/20 text-yellow-700 ring-1 ring-inset ring-gold-300",
  draft:     "bg-slate-100 text-slate-500",
  published: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
  closed:    "bg-slate-200 text-slate-600",
};

const dotColors: Record<BadgeVariant, string> = {
  default:   "bg-slate-400",
  success:   "bg-emerald-500",
  warning:   "bg-amber-500",
  danger:    "bg-red-500",
  info:      "bg-navy-500",
  gold:      "bg-yellow-500",
  draft:     "bg-slate-400",
  published: "bg-emerald-500",
  closed:    "bg-slate-400",
};

type Props = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
  dot?: boolean;
};

export function Badge({ className, variant = "default", dot = false, children, ...rest }: Props) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        "transition-colors duration-[--duration-fast]",
        variants[variant],
        className
      )}
      {...rest}
    >
      {dot && (
        <span
          className={clsx("w-1.5 h-1.5 rounded-full mr-1.5 shrink-0", dotColors[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds. Note: existing `variant="purple"` usages will throw a TypeScript error — search and replace them with `variant="info"`.

- [ ] **Step 3: Replace any remaining `variant="purple"` usages**

```bash
# Find usages
grep -r "variant=\"purple\"" src/
```

Replace each with `variant="info"`. If none found, proceed.

- [ ] **Step 4: Verify build again**

```bash
npm run build
```

Expected: Build succeeds with no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/Badge.tsx
git commit -m "feat: update Badge with semantic token variants, dot prop, gold variant"
```

---

## Task 5: Update Input component + create FormField

**Files:**
- Modify: `src/components/ui/Input.tsx`
- Create: `src/components/ui/FormField.tsx`
- Modify: `src/components/ui/Label.tsx`

- [ ] **Step 1: Replace Input.tsx**

```tsx
// src/components/ui/Input.tsx
"use client";
import { InputHTMLAttributes, ReactNode, forwardRef } from "react";
import { clsx } from "clsx";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  error?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ className, error, leftIcon, rightIcon, ...rest }, ref) {
    if (leftIcon || rightIcon) {
      return (
        <div className="relative">
          {leftIcon && (
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            className={clsx(
              "w-full rounded-lg border bg-white text-sm text-slate-900 placeholder:text-slate-400",
              "transition-colors duration-[--duration-base]",
              "focus:outline-none focus:ring-2 focus:ring-brand-100 focus:border-brand-400",
              "hover:border-slate-300",
              "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed",
              error ? "border-red-400 focus:ring-red-100 focus:border-red-400" : "border-slate-200",
              leftIcon  ? "pl-9 pr-3 py-2" : "px-3 py-2",
              rightIcon ? "pr-9" : "",
              className
            )}
            {...rest}
          />
          {rightIcon && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
              {rightIcon}
            </div>
          )}
        </div>
      );
    }

    return (
      <input
        ref={ref}
        className={clsx(
          "w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400",
          "transition-colors duration-[--duration-base]",
          "focus:outline-none focus:ring-2 focus:ring-brand-100 focus:border-brand-400",
          "hover:border-slate-300",
          "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed",
          error ? "border-red-400 focus:ring-red-100 focus:border-red-400" : "border-slate-200",
          className
        )}
        {...rest}
      />
    );
  }
);
```

- [ ] **Step 2: Replace Label.tsx**

```tsx
// src/components/ui/Label.tsx
import { LabelHTMLAttributes } from "react";
import { clsx } from "clsx";

type LabelProps = LabelHTMLAttributes<HTMLLabelElement> & {
  required?: boolean;
};

export function Label({ className, required, children, ...rest }: LabelProps) {
  return (
    <label
      className={clsx("block text-sm font-medium text-slate-700 mb-1.5", className)}
      {...rest}
    >
      {children}
      {required && (
        <span className="text-brand-600 ml-0.5" aria-hidden="true">*</span>
      )}
    </label>
  );
}
```

- [ ] **Step 3: Create FormField.tsx**

```tsx
// src/components/ui/FormField.tsx
import { ReactNode } from "react";
import { clsx } from "clsx";
import { Label } from "./Label";

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: ReactNode;
}

export function FormField({
  label,
  htmlFor,
  required,
  error,
  className,
  children,
}: FormFieldProps) {
  return (
    <div className={clsx("space-y-0", className)}>
      <Label htmlFor={htmlFor} required={required}>
        {label}
      </Label>
      {children}
      {error && (
        <p className="flex items-center gap-1 text-xs text-red-600 mt-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10" strokeWidth="2" />
            <line x1="12" y1="8" x2="12" y2="12" strokeWidth="2" />
            <line x1="12" y1="16" x2="12.01" y2="16" strokeWidth="2" />
          </svg>
          {error}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/Input.tsx src/components/ui/Label.tsx src/components/ui/FormField.tsx
git commit -m "feat: update Input with brand focus, icon slots; add FormField wrapper component"
```

---

## Task 6: Update Card component

**Files:**
- Modify: `src/components/ui/Card.tsx`

- [ ] **Step 1: Replace Card.tsx**

```tsx
// src/components/ui/Card.tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  hoverable?: boolean;
};

export function Card({ className, hoverable = false, ...rest }: CardProps) {
  return (
    <div
      className={clsx(
        "rounded-xl bg-white shadow-card border border-slate-100",
        hoverable && [
          "cursor-pointer",
          "transition-all duration-[--duration-base]",
          "hover:shadow-card-hover hover:-translate-y-0.5",
        ],
        className
      )}
      {...rest}
    />
  );
}

export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "px-5 py-4 border-b border-[--color-border-subtle]",
        "flex items-center justify-between gap-3",
        className
      )}
      {...rest}
    />
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("p-5", className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "px-5 py-3 border-t border-[--color-border-subtle]",
        "bg-slate-50/60 rounded-b-xl",
        className
      )}
      {...rest}
    />
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds. No existing usages broken — `CardFooter` is a new export.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/Card.tsx
git commit -m "feat: update Card with border, hoverable prop, and CardFooter slot"
```

---

## Task 7: Update Table component

**Files:**
- Modify: `src/components/ui/Table.tsx`

- [ ] **Step 1: Replace Table.tsx**

```tsx
// src/components/ui/Table.tsx
import {
  HTMLAttributes,
  TableHTMLAttributes,
  ThHTMLAttributes,
  TdHTMLAttributes,
  createContext,
  useContext,
} from "react";
import { clsx } from "clsx";

type Density = "comfortable" | "compact";
const DensityContext = createContext<Density>("comfortable");

type TableProps = TableHTMLAttributes<HTMLTableElement> & {
  density?: Density;
};

export function Table({ className, density = "comfortable", ...rest }: TableProps) {
  return (
    <DensityContext.Provider value={density}>
      <div className="rounded-xl overflow-hidden border border-slate-200">
        <table className={clsx("min-w-full divide-y divide-slate-200", className)} {...rest} />
      </div>
    </DensityContext.Provider>
  );
}

export function THead({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={clsx("bg-slate-50 border-b-2 border-slate-200", className)} {...rest} />;
}

export function TBody({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={clsx("divide-y divide-slate-100 bg-white", className)} {...rest} />;
}

export function TR({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={clsx(
        "group transition-colors duration-[--duration-fast]",
        "hover:bg-brand-50/40",
        className
      )}
      {...rest}
    />
  );
}

export function TH({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  const density = useContext(DensityContext);
  return (
    <th
      className={clsx(
        "text-left text-xs font-semibold text-slate-500 uppercase tracking-wide",
        "first:pl-5 last:pr-5",
        density === "comfortable" ? "px-4 py-3" : "px-3 py-2",
        className
      )}
      {...rest}
    />
  );
}

export function TD({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  const density = useContext(DensityContext);
  return (
    <td
      className={clsx(
        "text-sm text-slate-800",
        "first:pl-5 last:pr-5",
        "border-b border-[--color-border-subtle] last:border-b-0",
        density === "comfortable" ? "px-4 py-3" : "px-3 py-2",
        className
      )}
      {...rest}
    />
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds. Existing table usages still work — the wrapper `div` is new but transparent to consumers.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/Table.tsx
git commit -m "feat: update Table with contained wrapper, hover rows, density prop, border refinements"
```

---

## Task 8: Create EmptyState component

**Files:**
- Create: `src/components/EmptyState.tsx`

- [ ] **Step 1: Create EmptyState.tsx**

```tsx
// src/components/EmptyState.tsx
import { ReactNode } from "react";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  message: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  return (
    <div className="py-16 flex flex-col items-center justify-center text-center">
      <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-4 text-slate-400">
        {icon}
      </div>
      <p className="text-sm font-semibold text-slate-700 mb-1">{title}</p>
      <p className="text-sm text-slate-400 max-w-[280px] leading-relaxed mb-4">{message}</p>
      {action && <div>{action}</div>}
    </div>
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/components/EmptyState.tsx
git commit -m "feat: add EmptyState component"
```

---

## Task 9: Update Skeleton component

**Files:**
- Modify: `src/components/ui/Skeleton.tsx`

- [ ] **Step 1: Read the current Skeleton file to understand what it exports**

Read `src/components/ui/Skeleton.tsx` and note the existing export. It currently exports a basic `Skeleton` component.

- [ ] **Step 2: Replace Skeleton.tsx with base + composed patterns**

```tsx
// src/components/ui/Skeleton.tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx("bg-slate-200 animate-pulse rounded", className)}
      {...rest}
    />
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-xl bg-white shadow-card border border-slate-100 p-5">
      <div className="flex items-start justify-between mb-4">
        <Skeleton className="w-10 h-10 rounded-xl" />
        <Skeleton className="w-12 h-5 rounded-full" />
      </div>
      <Skeleton className="w-20 h-8 mb-2 rounded" />
      <Skeleton className="w-16 h-3 mb-1 rounded" />
      <Skeleton className="w-24 h-3 rounded" />
    </div>
  );
}

export function TableRowSkeleton({ cols = 5 }: { cols?: number }) {
  const widths = ["w-8", "w-24", "w-32", "w-16", "w-12"];
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <Skeleton className={clsx("h-4 rounded", widths[i % widths.length])} />
        </td>
      ))}
    </tr>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl bg-white shadow-card border border-slate-100">
      <div className="px-5 py-4 border-b border-slate-100">
        <Skeleton className="w-32 h-4 rounded" />
      </div>
      <div className="p-5 space-y-3">
        <Skeleton className="w-full h-4 rounded" />
        <Skeleton className="w-4/5 h-4 rounded" />
        <Skeleton className="w-3/5 h-4 rounded" />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 4: Commit**

```bash
git add src/components/ui/Skeleton.tsx
git commit -m "feat: add StatCardSkeleton, TableRowSkeleton, CardSkeleton composed patterns"
```

---

## Task 10: Create useCounter hook + tests

**Files:**
- Create: `src/hooks/useCounter.ts`
- Create: `src/hooks/__tests__/useCounter.test.ts`

- [ ] **Step 1: Create test file**

```ts
// src/hooks/__tests__/useCounter.test.ts
import { describe, it, expect } from "vitest";
import { getCounterSteps } from "../useCounter";

describe("getCounterSteps", () => {
  it("returns array of length equal to steps param", () => {
    const steps = getCounterSteps(0, 100, 10);
    expect(steps.length).toBe(10);
  });

  it("first value is 0 when start is 0", () => {
    const steps = getCounterSteps(0, 100, 10);
    expect(steps[0]).toBe(0);
  });

  it("last value equals target", () => {
    const steps = getCounterSteps(0, 100, 10);
    expect(steps[steps.length - 1]).toBe(100);
  });

  it("works with non-zero start", () => {
    const steps = getCounterSteps(50, 100, 5);
    expect(steps[0]).toBe(50);
    expect(steps[steps.length - 1]).toBe(100);
  });

  it("returns [target] when steps is 1", () => {
    const steps = getCounterSteps(0, 42, 1);
    expect(steps).toEqual([42]);
  });

  it("returns empty array when steps is 0", () => {
    const steps = getCounterSteps(0, 42, 0);
    expect(steps).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test
```

Expected: FAIL — `getCounterSteps` is not defined.

- [ ] **Step 3: Implement useCounter.ts**

```ts
// src/hooks/useCounter.ts
"use client";
import { useState, useEffect, useRef } from "react";

/**
 * Generates an array of intermediate values from `start` to `target`
 * using an ease-out curve. Exported for unit testing.
 */
export function getCounterSteps(start: number, target: number, steps: number): number[] {
  if (steps === 0) return [];
  if (steps === 1) return [target];
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps;
    // ease-out: t^0.4 gives a fast start, gentle finish
    const eased = Math.pow(t, 0.4);
    return Math.round(start + (target - start) * eased);
  });
}

/**
 * Animates a number from 0 to `target` over `duration` ms.
 * Respects prefers-reduced-motion — returns target immediately if set.
 */
export function useCounter(target: number, duration = 800): number {
  const [value, setValue] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    // Respect reduced motion preference
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setValue(target);
      return;
    }

    const steps = 30;
    const interval = duration / steps;
    const counterSteps = getCounterSteps(0, target, steps);
    let stepIndex = 0;

    function tick() {
      if (stepIndex < counterSteps.length) {
        setValue(counterSteps[stepIndex]);
        stepIndex++;
        rafRef.current = window.setTimeout(tick, interval) as unknown as number;
      }
    }

    setValue(0);
    rafRef.current = window.setTimeout(tick, 50) as unknown as number; // brief delay after mount

    return () => {
      if (rafRef.current !== null) clearTimeout(rafRef.current);
    };
  }, [target, duration]);

  return value;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test
```

Expected: All 6 `getCounterSteps` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useCounter.ts src/hooks/__tests__/useCounter.test.ts
git commit -m "feat: add useCounter hook with ease-out animation and reduced-motion support"
```

---

## Task 11: Create StatCard component

**Files:**
- Create: `src/components/ui/StatCard.tsx`

- [ ] **Step 1: Create StatCard.tsx**

```tsx
// src/components/ui/StatCard.tsx
"use client";
import { ReactNode } from "react";
import { clsx } from "clsx";
import { useCounter } from "@/hooks/useCounter";

type IconColor = "brand" | "navy" | "success" | "warning" | "neutral";
type TrendDirection = "up" | "down" | "neutral";

interface StatCardProps {
  icon: ReactNode;
  /** Numeric string like "42" or "84%" — numeric part is animated, suffix preserved */
  metric: string;
  label: string;
  context: string;
  trend?: string;
  trendDirection?: TrendDirection;
  hero?: boolean;
  iconColor?: IconColor;
  className?: string;
}

const iconColorMap: Record<IconColor, string> = {
  brand:   "bg-brand-100 text-brand-600",
  navy:    "bg-navy-100 text-navy-600",
  success: "bg-emerald-50 text-emerald-600",
  warning: "bg-amber-50 text-amber-600",
  neutral: "bg-slate-100 text-slate-500",
};

const trendMap: Record<TrendDirection, string> = {
  up:      "bg-emerald-50 text-emerald-700",
  down:    "bg-red-50 text-red-600",
  neutral: "bg-slate-100 text-slate-500",
};

const trendPrefix: Record<TrendDirection, string> = {
  up: "↑", down: "↓", neutral: "→",
};

/** Splits "84%" into { num: 84, suffix: "%" }. Returns null if not parseable. */
function parseMetric(metric: string): { num: number; suffix: string } | null {
  const match = metric.match(/^(\d+(?:\.\d+)?)(.*)/);
  if (!match) return null;
  return { num: parseFloat(match[1]), suffix: match[2] ?? "" };
}

function AnimatedMetric({ metric, hero }: { metric: string; hero: boolean }) {
  const parsed = parseMetric(metric);
  const animated = useCounter(parsed?.num ?? 0, 800);

  if (!parsed) {
    return (
      <span className={clsx(hero ? "metric-hero text-white" : "metric-value")}>
        {metric}
      </span>
    );
  }

  const display = Number.isInteger(parsed.num)
    ? animated.toString()
    : animated.toFixed(1);

  return (
    <span className={clsx(hero ? "metric-hero text-white" : "metric-value", "animate-counter-in")}>
      {display}{parsed.suffix}
    </span>
  );
}

export function StatCard({
  icon,
  metric,
  label,
  context,
  trend,
  trendDirection = "neutral",
  hero = false,
  iconColor = "brand",
  className,
}: StatCardProps) {
  if (hero) {
    return (
      <div
        className={clsx(
          "rounded-3xl p-6 shadow-modal text-white",
          "bg-gradient-to-br from-brand-600 to-brand-800",
          className
        )}
      >
        <div className="flex items-start justify-between mb-4">
          <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center">
            {icon}
          </div>
          {trend && (
            <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium bg-white/20 text-white")}>
              {trendPrefix[trendDirection]} {trend}
            </span>
          )}
        </div>
        <AnimatedMetric metric={metric} hero />
        <p className="text-xs font-semibold uppercase tracking-wide text-white/70 mt-1">{label}</p>
        <p className="text-xs text-white/60 mt-1">{context}</p>
      </div>
    );
  }

  return (
    <div className={clsx("rounded-xl bg-white shadow-card border border-slate-100 p-5", className)}>
      <div className="flex items-start justify-between mb-3">
        <div className={clsx("w-10 h-10 rounded-xl flex items-center justify-center", iconColorMap[iconColor])}>
          {icon}
        </div>
        {trend && (
          <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", trendMap[trendDirection])}>
            {trendPrefix[trendDirection]} {trend}
          </span>
        )}
      </div>
      <AnimatedMetric metric={metric} hero={false} />
      <p className="card-title mt-1">{label}</p>
      <p className="caption-text mt-1">{context}</p>
    </div>
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/StatCard.tsx
git commit -m "feat: add StatCard component with animated counter, hero variant, trend badge"
```

---

## Task 12: Create nav-config.ts + tests

**Files:**
- Create: `src/lib/nav-config.ts`
- Create: `src/lib/__tests__/nav-config.test.ts`

- [ ] **Step 1: Write tests first**

```ts
// src/lib/__tests__/nav-config.test.ts
import { describe, it, expect } from "vitest";
import { facultyNav, adminNav, studentNav, getNavForRole } from "../nav-config";

describe("nav-config", () => {
  it("facultyNav has 3 groups", () => {
    expect(facultyNav.length).toBe(3);
  });

  it("adminNav has 3 groups", () => {
    expect(adminNav.length).toBe(3);
  });

  it("studentNav has 3 groups", () => {
    expect(studentNav.length).toBe(3);
  });

  it("every nav item has href, label, iconKey", () => {
    const allConfigs = [facultyNav, adminNav, studentNav];
    for (const config of allConfigs) {
      for (const group of config) {
        for (const item of group.items) {
          expect(item.href).toBeTruthy();
          expect(item.label).toBeTruthy();
          expect(item.iconKey).toBeTruthy();
        }
      }
    }
  });

  it("faculty Dashboard isActive returns true for /faculty exactly", () => {
    const dashboardItem = facultyNav[0].items[0];
    expect(dashboardItem.isActive("/faculty")).toBe(true);
    expect(dashboardItem.isActive("/faculty/classes")).toBe(false);
  });

  it("faculty Classes isActive returns true for /faculty/exams/* paths", () => {
    const classesItem = facultyNav[1].items[0];
    expect(classesItem.isActive("/faculty/exams/abc123")).toBe(true);
    expect(classesItem.isActive("/faculty/attempts/xyz")).toBe(true);
  });

  it("getNavForRole returns correct config", () => {
    expect(getNavForRole("faculty")).toBe(facultyNav);
    expect(getNavForRole("admin")).toBe(adminNav);
    expect(getNavForRole("student")).toBe(studentNav);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm run test
```

Expected: FAIL — `nav-config` not found.

- [ ] **Step 3: Create nav-config.ts**

```ts
// src/lib/nav-config.ts

export type IconKey =
  | "dashboard"
  | "classes"
  | "notifications"
  | "users"
  | "academic-years"
  | "exams";

export type NavRole = "faculty" | "admin" | "student";

export interface NavItemConfig {
  href: string;
  label: string;
  iconKey: IconKey;
  isActive: (pathname: string) => boolean;
  badgeKey?: "notifications";
}

export interface NavGroupConfig {
  label: string;
  items: NavItemConfig[];
}

export const facultyNav: NavGroupConfig[] = [
  {
    label: "OVERVIEW",
    items: [
      {
        href: "/faculty",
        label: "Dashboard",
        iconKey: "dashboard",
        isActive: (p) => p === "/faculty",
      },
    ],
  },
  {
    label: "ACADEMIC",
    items: [
      {
        href: "/faculty/classes",
        label: "Classes",
        iconKey: "classes",
        isActive: (p) =>
          p.startsWith("/faculty/classes") ||
          p.startsWith("/faculty/exams") ||
          p.startsWith("/faculty/attempts"),
      },
    ],
  },
  {
    label: "COMMUNICATION",
    items: [
      {
        href: "/faculty/notifications",
        label: "Notifications",
        iconKey: "notifications",
        isActive: (p) => p.startsWith("/faculty/notifications"),
        badgeKey: "notifications",
      },
    ],
  },
];

export const adminNav: NavGroupConfig[] = [
  {
    label: "OVERVIEW",
    items: [
      {
        href: "/admin",
        label: "Dashboard",
        iconKey: "dashboard",
        isActive: (p) => p === "/admin",
      },
    ],
  },
  {
    label: "MANAGEMENT",
    items: [
      {
        href: "/admin/users",
        label: "Users",
        iconKey: "users",
        isActive: (p) => p.startsWith("/admin/users"),
      },
      {
        href: "/admin/academic-years",
        label: "Academic Years",
        iconKey: "academic-years",
        isActive: (p) => p.startsWith("/admin/academic-years"),
      },
    ],
  },
  {
    label: "COMMUNICATION",
    items: [
      {
        href: "/admin/notifications",
        label: "Notifications",
        iconKey: "notifications",
        isActive: (p) => p.startsWith("/admin/notifications"),
        badgeKey: "notifications",
      },
    ],
  },
];

export const studentNav: NavGroupConfig[] = [
  {
    label: "OVERVIEW",
    items: [
      {
        href: "/student",
        label: "Dashboard",
        iconKey: "dashboard",
        isActive: (p) => p === "/student",
      },
    ],
  },
  {
    label: "ACADEMIC",
    items: [
      {
        href: "/student/exams",
        label: "My Exams",
        iconKey: "exams",
        isActive: (p) => p.startsWith("/student/exams"),
      },
    ],
  },
  {
    label: "COMMUNICATION",
    items: [
      {
        href: "/student/notifications",
        label: "Notifications",
        iconKey: "notifications",
        isActive: (p) => p.startsWith("/student/notifications"),
        badgeKey: "notifications",
      },
    ],
  },
];

export function getNavForRole(role: NavRole): NavGroupConfig[] {
  switch (role) {
    case "faculty": return facultyNav;
    case "admin":   return adminNav;
    case "student": return studentNav;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test
```

Expected: All 7 nav-config tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nav-config.ts src/lib/__tests__/nav-config.test.ts
git commit -m "feat: add nav-config with role-based navigation groups and isActive logic"
```

---

## Task 13: Create useFocusTrap hook

**Files:**
- Create: `src/hooks/useFocusTrap.ts`

- [ ] **Step 1: Create useFocusTrap.ts**

```ts
// src/hooks/useFocusTrap.ts
"use client";
import { useEffect, RefObject } from "react";

const FOCUSABLE_SELECTORS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

/**
 * Traps keyboard focus inside `containerRef` when `active` is true.
 * Restores focus to the previously focused element when deactivated.
 */
export function useFocusTrap(containerRef: RefObject<HTMLElement>, active: boolean): void {
  useEffect(() => {
    if (!active || !containerRef.current) return;

    const container = containerRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    // Focus the first focusable element
    const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS);
    focusable[0]?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Tab") return;

      const all = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS));
      if (all.length === 0) { e.preventDefault(); return; }

      const first = all[0];
      const last  = all[all.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [active, containerRef]);
}
```

- [ ] **Step 2: Verify build (TypeScript check)**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useFocusTrap.ts
git commit -m "feat: add useFocusTrap hook for accessible keyboard navigation in drawers and modals"
```

---

## Task 14: Create useSidebarSwipe hook

**Files:**
- Create: `src/hooks/useSidebarSwipe.ts`

- [ ] **Step 1: Create useSidebarSwipe.ts**

```ts
// src/hooks/useSidebarSwipe.ts
"use client";
import { useEffect, RefObject } from "react";

const SWIPE_THRESHOLD = 60; // px

/**
 * Detects a left swipe gesture on `targetRef` and calls `onSwipeLeft`.
 * Used to close the mobile sidebar drawer.
 */
export function useSidebarSwipe(
  targetRef: RefObject<HTMLElement>,
  onSwipeLeft: () => void,
  enabled: boolean
): void {
  useEffect(() => {
    if (!enabled || !targetRef.current) return;

    const el = targetRef.current;
    let startX = 0;

    function handleTouchStart(e: TouchEvent) {
      startX = e.touches[0].clientX;
    }

    function handleTouchEnd(e: TouchEvent) {
      const endX = e.changedTouches[0].clientX;
      const deltaX = startX - endX;
      if (deltaX > SWIPE_THRESHOLD) {
        onSwipeLeft();
      }
    }

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchend", handleTouchEnd);
    };
  }, [enabled, targetRef, onSwipeLeft]);
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useSidebarSwipe.ts
git commit -m "feat: add useSidebarSwipe hook for mobile drawer close gesture"
```

---

## Task 15: Create Sidebar component

**Files:**
- Create: `src/components/Sidebar.tsx`

- [ ] **Step 1: Create Sidebar.tsx**

```tsx
// src/components/Sidebar.tsx
"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import { NavGroupConfig } from "@/lib/nav-config";

// ── SVG Icons ────────────────────────────────────────────────

function IconDashboard() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function IconClasses() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
    </svg>
  );
}

function IconNotifications() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function IconExams() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard: <IconDashboard />,
  classes: <IconClasses />,
  notifications: <IconNotifications />,
  users: <IconUsers />,
  "academic-years": <IconCalendar />,
  exams: <IconExams />,
};

// ── Component ────────────────────────────────────────────────

interface SidebarProps {
  navGroups: NavGroupConfig[];
  userName: string;
  userEmail: string;
  role: string;
  unreadCount: number;
  collapsed: boolean;
}

export function Sidebar({
  navGroups,
  userName,
  userEmail,
  role,
  unreadCount,
  collapsed,
}: SidebarProps) {
  const pathname = usePathname();
  const router   = useRouter();

  const initials = userName
    .split(" ")
    .map((n) => n[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const roleLabel =
    role === "FACULTY" ? "Faculty" :
    role === "ADMIN"   ? "Admin"   :
    role === "STUDENT" ? "Student" : role;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <aside
      className={clsx(
        "flex flex-col bg-white border-r border-slate-100 shadow-sidebar h-full",
        "transition-[width] duration-[--duration-base]",
        collapsed ? "w-[72px]" : "w-[240px]"
      )}
    >
      {/* Brand block */}
      <div
        className={clsx(
          "flex items-center gap-3 border-b border-slate-100",
          collapsed ? "px-[18px] py-5 justify-center" : "px-4 py-5"
        )}
      >
        <div className="w-8 h-8 rounded-xl bg-brand-600 text-white font-bold text-sm flex items-center justify-center shrink-0 select-none">
          A
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-semibold text-navy-600 tracking-tight text-sm leading-tight">AUDITLY</div>
            <div className="text-xs text-slate-400 leading-tight">Academic Audit Platform</div>
          </div>
        )}
      </div>

      {/* Role chip */}
      {!collapsed && (
        <div className="mx-4 mt-3 mb-1">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-brand-600 bg-brand-50 rounded-full px-2.5 py-0.5">
            {roleLabel} Portal
          </span>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-2" aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 px-4 pt-4 pb-1 select-none">
                {group.label}
              </div>
            ) : (
              <div className="pt-3" />
            )}

            {group.items.map((item) => {
              const active = item.isActive(pathname);
              const badge  = item.badgeKey === "notifications" ? unreadCount : 0;

              return (
                <div key={item.href} className="relative group mx-2">
                  <Link
                    href={item.href}
                    className={clsx(
                      "flex items-center gap-3 py-2.5 rounded-lg text-sm",
                      "transition-all duration-[--duration-base]",
                      collapsed
                        ? "justify-center w-10 mx-auto px-0"
                        : "px-4",
                      active
                        ? "bg-brand-100 text-brand-700 font-semibold"
                        : "text-slate-500 font-medium hover:bg-slate-50 hover:text-slate-800 hover:translate-x-[1px]"
                    )}
                    style={active ? { boxShadow: "inset 3px 0 0 #800000" } : undefined}
                    aria-current={active ? "page" : undefined}
                  >
                    <span className="shrink-0 flex items-center justify-center">
                      {ICON_MAP[item.iconKey]}
                    </span>
                    {!collapsed && <span className="flex-1">{item.label}</span>}
                    {!collapsed && badge > 0 && (
                      <span className="bg-brand-600 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 min-w-[18px] text-center leading-none">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                    {collapsed && badge > 0 && (
                      <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-brand-600 rounded-full" aria-label={`${badge} unread`} />
                    )}
                  </Link>

                  {/* Active dot indicator when collapsed */}
                  {collapsed && active && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-brand-600 pointer-events-none" />
                  )}

                  {/* Tooltip when collapsed */}
                  {collapsed && (
                    <div className="absolute left-[80px] top-1/2 -translate-y-1/2 z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-[120ms]">
                      <div className="bg-navy-600 text-white text-xs px-2.5 py-1.5 rounded-lg shadow-dropdown whitespace-nowrap">
                        {item.label}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom user block */}
      <div className="border-t border-slate-100 p-3 space-y-0.5">
        {!collapsed ? (
          <>
            <div className="flex items-center gap-2.5 px-2 py-2">
              <div className="w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 select-none">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-800 truncate">{userName}</div>
                <div className="text-xs text-slate-400 truncate">{userEmail}</div>
              </div>
            </div>
            <Link
              href="/account/profile"
              className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-lg transition-colors w-full"
            >
              Account &amp; Profile
            </Link>
            <button
              onClick={logout}
              className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors w-full"
            >
              <IconLogout />
              Sign out
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center select-none">
              {initials}
            </div>
            <button
              onClick={logout}
              title="Sign out"
              className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
            >
              <IconLogout />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/components/Sidebar.tsx
git commit -m "feat: add Sidebar component with grouped nav, active indicators, collapsed mode, tooltips"
```

---

## Task 16: Create AppShell component

**Files:**
- Create: `src/components/AppShell.tsx`

- [ ] **Step 1: Create AppShell.tsx**

```tsx
// src/components/AppShell.tsx
"use client";
import { ReactNode, useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { Sidebar } from "./Sidebar";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useSidebarSwipe } from "@/hooks/useSidebarSwipe";
import { getNavForRole, NavRole } from "@/lib/nav-config";

interface AppShellProps {
  /** Display name for the logged-in user */
  userName: string;
  userEmail: string;
  /** "FACULTY" | "ADMIN" | "STUDENT" */
  role: string;
  /** Unread notification count — passed to nav badge */
  unreadCount?: number;
  /** Use max-w-7xl for analytics-heavy pages */
  wide?: boolean;
  children: ReactNode;
}

export function AppShell({
  userName,
  userEmail,
  role,
  unreadCount = 0,
  wide = false,
  children,
}: AppShellProps) {
  const pathname           = usePathname();
  const [drawerOpen, setDrawerOpen]   = useState(false);
  const [collapsed, setCollapsed]     = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  // Focus trap for mobile drawer
  useFocusTrap(drawerRef, drawerOpen);

  // Swipe to close mobile drawer
  useSidebarSwipe(drawerRef, () => setDrawerOpen(false), drawerOpen);

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Collapse to icon-mode on tablet
  useEffect(() => {
    function handleResize() {
      const w = window.innerWidth;
      if (w >= 1024)      setCollapsed(false);  // desktop: full
      else if (w >= 768)  setCollapsed(true);   // tablet: icons only
      // mobile: drawer, no collapse state needed
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Close drawer on Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const navRole = (role.toLowerCase() as NavRole) in { faculty: 1, admin: 1, student: 1 }
    ? (role.toLowerCase() as NavRole)
    : "faculty";
  const navGroups = getNavForRole(navRole);

  const sidebarProps = { navGroups, userName, userEmail, role, unreadCount, collapsed };

  return (
    <div className="min-h-screen bg-[--color-surface]">

      {/* ── Desktop / Tablet sidebar (fixed) ── */}
      <div
        className={clsx(
          "fixed inset-y-0 left-0 z-30 hidden md:flex",
          "transition-[width] duration-[--duration-base]",
          collapsed ? "w-[72px]" : "w-[240px]"
        )}
      >
        <Sidebar {...sidebarProps} />
      </div>

      {/* ── Mobile drawer ── */}
      <>
        {/* Backdrop */}
        <div
          className={clsx(
            "fixed inset-0 z-40 md:hidden",
            "bg-navy-900/50 backdrop-blur-sm",
            "transition-opacity duration-[--duration-slow]",
            drawerOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          )}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />

        {/* Drawer panel */}
        <div
          ref={drawerRef}
          className={clsx(
            "fixed inset-y-0 left-0 z-50 w-[240px] md:hidden",
            "transition-transform duration-[--duration-slow]",
            drawerOpen ? "translate-x-0" : "-translate-x-full"
          )}
          aria-label="Navigation drawer"
          aria-modal="true"
          role="dialog"
        >
          <Sidebar {...sidebarProps} collapsed={false} />
        </div>
      </>

      {/* ── Mobile top bar (hamburger) ── */}
      <header className="fixed top-0 left-0 right-0 z-20 h-12 bg-white border-b border-slate-100 flex items-center px-4 md:hidden">
        <button
          onClick={() => setDrawerOpen(true)}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <div className="ml-3 font-semibold text-navy-600 text-sm tracking-tight">AUDITLY</div>
      </header>

      {/* ── Content area ── */}
      <main
        className={clsx(
          "transition-[margin] duration-[--duration-base]",
          "pt-12 md:pt-0",          // offset for mobile top bar
          collapsed ? "md:ml-[72px]" : "md:ml-[240px]"
        )}
      >
        <div
          className={clsx(
            "mx-auto px-6 py-8",
            wide ? "max-w-7xl" : "max-w-6xl"
          )}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/components/AppShell.tsx
git commit -m "feat: add AppShell with responsive sidebar, mobile drawer, focus trap, and swipe-to-close"
```

---

## Task 17: Update layouts to use AppShell

**Files:**
- Modify: `src/app/(faculty)/faculty/layout.tsx`
- Modify: `src/app/(admin)/admin/layout.tsx`
- Modify: `src/app/(student)/student/layout.tsx`

- [ ] **Step 1: Read each layout file to understand current structure**

Read:
- `src/app/(faculty)/faculty/layout.tsx`
- `src/app/(admin)/admin/layout.tsx`
- `src/app/(student)/student/layout.tsx`

Note: each one currently uses `PlatformShell` with the old nav components.

- [ ] **Step 2: Replace faculty layout**

```tsx
// src/app/(faculty)/faculty/layout.tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { NotificationBell } from "@/components/NotificationBell";
import { prisma } from "@/lib/db";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "FACULTY") redirect("/login");

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, read: false },
  }).catch(() => 0);

  return (
    <AppShell
      userName={`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email}
      userEmail={user.email}
      role={user.role}
      unreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}
```

- [ ] **Step 3: Replace admin layout**

```tsx
// src/app/(admin)/admin/layout.tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { prisma } from "@/lib/db";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, read: false },
  }).catch(() => 0);

  return (
    <AppShell
      userName={`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email}
      userEmail={user.email}
      role={user.role}
      unreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}
```

- [ ] **Step 4: Replace student layout**

```tsx
// src/app/(student)/student/layout.tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { prisma } from "@/lib/db";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, read: false },
  }).catch(() => 0);

  return (
    <AppShell
      userName={`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email}
      userEmail={user.email}
      role={user.role}
      unreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}
```

- [ ] **Step 5: Verify build**

```bash
npm run build
```

Expected: Build succeeds. If there are errors about missing `notification` model in Prisma, replace the unreadCount query with `0` temporarily — the notification count is a nice-to-have that can be fixed when the schema is confirmed.

- [ ] **Step 6: Start dev server and visually verify sidebar appears**

```bash
npm run dev
```

Open `http://localhost:3000/faculty` — verify: sidebar visible on desktop, icon-only on tablet (~900px), hamburger on mobile.

- [ ] **Step 7: Commit**

```bash
git add src/app/\(faculty\)/faculty/layout.tsx src/app/\(admin\)/admin/layout.tsx src/app/\(student\)/student/layout.tsx
git commit -m "feat: switch all role layouts to AppShell with sidebar navigation"
```

---

## Task 18: Update AccountMenu + NotificationBell token swap

**Files:**
- Modify: `src/components/AccountMenu.tsx`
- Modify: `src/components/NotificationBell.tsx`

- [ ] **Step 1: Read AccountMenu.tsx and NotificationBell.tsx**

Note all occurrences of `indigo` color classes — these need swapping to `brand` or `navy`.

- [ ] **Step 2: In AccountMenu.tsx — replace indigo with brand/navy**

Find and replace within the file:
- `indigo-600` → `brand-600`
- `indigo-700` → `brand-700`
- `indigo-50` → `brand-50`
- `indigo-100` → `brand-100`

Any user avatar or role-accent backgrounds that were indigo → `navy-600`.

- [ ] **Step 3: In NotificationBell.tsx — replace indigo with brand**

Find and replace within the file:
- `indigo-600` → `brand-600`
- `indigo-100` → `brand-100`
- Any dot/badge indicators → `brand-600`

- [ ] **Step 4: Verify build + lint**

```bash
npm run build && npm run lint
```

Expected: Build succeeds, no lint errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/AccountMenu.tsx src/components/NotificationBell.tsx
git commit -m "chore: swap indigo → brand/navy tokens in AccountMenu and NotificationBell"
```

---

## Phase 1 Complete ✓

At this point the design system foundation is fully in place:

- ✅ Tailwind color palette: brand (maroon), navy, gold
- ✅ CSS custom properties: surfaces, semantic states, motion tokens, keyframes
- ✅ All UI components upgraded: Button, Badge, Input, Card, Table, Skeleton
- ✅ New components: FormField, StatCard, EmptyState
- ✅ New hooks: useCounter, useFocusTrap, useSidebarSwipe
- ✅ Nav config with role-based groups + unit tests
- ✅ Sidebar with grouped nav, active inset indicator, collapsed mode, tooltips
- ✅ AppShell with responsive layout, mobile drawer, focus trap
- ✅ All role layouts switched to AppShell

**Proceed to:** `docs/superpowers/plans/2026-06-10-phase2-dashboards.md`
