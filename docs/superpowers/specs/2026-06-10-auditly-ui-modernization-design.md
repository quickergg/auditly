# Auditly UI/UX Modernization — Design Specification

**Date:** 2026-06-10
**Status:** Approved
**Scope:** Full system — design tokens, layout, components, dashboards, all pages

---

## 0. Project Context

Auditly is a Next.js 14 (App Router) + TypeScript + Tailwind CSS + Prisma academic examination management platform for PUP Lopez BSA. It serves three user roles — Faculty, Admin, Student — each with distinct dashboards, workflows, and data views.

**Current state at time of spec:**
- Brand color: Indigo (#4F46E5) — to be replaced entirely
- Shell: Horizontal top-nav, max-w-5xl, white/slate
- Stat cards: Plain label + number, no icons
- Animations: One modal keyframe only
- Design tokens: Minimal — 3 shadow sizes, indigo brand palette

**Goals:**
- Transform into a modern, premium, enterprise-grade academic platform
- Impress faculty during demos, support daily admin/faculty operations
- Foundation-first delivery: tokens → layout → components → dashboards → pages
- PWA-ready architecture from the start

---

## 1. Design Token System

### 1.1 Color Palette — `tailwind.config.ts` extensions

#### `brand` (Maroon/Crimson — primary identity)
| Token | Value | Usage |
|---|---|---|
| brand-50 | #FDF2F2 | Hover backgrounds, tinted surfaces |
| brand-100 | #FBE8E8 | Subtle fills, active nav backgrounds |
| brand-200 | #F5C6C6 | Borders on tinted surfaces |
| brand-300 | #D97070 | Light decorative tint |
| brand-400 | #A30000 | Hover tint alternative, soft accents |
| brand-500 | #8A0000 | Usable mid-primary |
| **brand-600** | **#800000** | **★ BRAND PRIMARY — buttons, active nav, logo mark** |
| brand-700 | #660000 | Hover state of primary |
| brand-800 | #4D0000 | Pressed/active state |
| brand-900 | #330000 | Darkest, near-black maroon |

> `#800000` is the anchor. Nothing above 500 should be used for large surfaces. 400 and below are tints only.

#### `navy` (Deep Navy — secondary)
| Token | Value | Usage |
|---|---|---|
| navy-50 | #EEF1F7 | Lightest tint |
| navy-100 | #D6DDF0 | Subtle fills |
| navy-300 | #5B74B8 | Chart lines, soft borders, UI accents |
| navy-500 | #2D4A8A | Info state, secondary interactive elements |
| **navy-600** | **#1A2B4C** | **SECONDARY BRAND — headings, structural accents** |
| navy-700 | #142240 | Hover on navy elements |
| navy-900 | #0A1120 | Near-black navy, deep text |

#### `gold` (Premium Gold — accent, use sparingly)
| Token | Value | Usage |
|---|---|---|
| gold-300 | #E8CC6B | Background tints ONLY — never large surfaces |
| gold-400 | #D4AF37 | Highlight moments ONLY (achievement, pass indicator, hero metric) |

**Hard rule:** Gold is never used for repeated UI elements, table rows, card borders, or any surface larger than an icon/badge. Maximum 2 gold elements visible at once per screen.

### 1.2 Semantic State Tokens

| State | Color | Hex | Usage |
|---|---|---|---|
| success | Emerald | #10B981 | Passed, correct, published, complete |
| warning | Amber | #F59E0B | In-progress, needs attention, draft |
| danger | Red | #EF4444 | Failed, error, overdue |
| info | navy-500 | #2D4A8A | Neutral info, announcements, system notes |
| neutral | slate-500 | #64748B | Closed, archived, default state |

CSS custom property aliases in `:root`:
```css
--color-success: #10B981;
--color-warning: #F59E0B;
--color-danger:  #EF4444;
--color-info:    #2D4A8A;
--color-neutral: #64748B;
```

### 1.3 Surface Layer — CSS Custom Properties (runtime-switchable)

```css
:root {
  --color-surface:        #F8FAFC;
  --color-surface-card:   #FFFFFF;
  --color-border:         #E2E8F0;
  --color-border-subtle:  #F1F5F9;
  --color-text-primary:   #0F172A;
  --color-text-secondary: #475569;
  --color-text-muted:     #94A3B8;
}
```

### 1.4 Shadow Scale

```
shadow-xs:         0 1px 2px rgba(0,0,0,0.05)
shadow-card:       0 1px 3px rgba(0,0,0,0.06), 0 4px 16px rgba(0,0,0,0.05)
shadow-card-hover: 0 4px 12px rgba(0,0,0,0.08), 0 8px 20px rgba(0,0,0,0.10)
shadow-sidebar:    2px 0 12px rgba(0,0,0,0.06)
shadow-dropdown:   0 4px 6px rgba(0,0,0,0.04), 0 10px 24px rgba(0,0,0,0.08)
shadow-modal:      0 20px 60px rgba(0,0,0,0.15), 0 8px 24px rgba(0,0,0,0.10)
```

Elevation hierarchy: `card` < `card-hover` < `dropdown` < `modal` — no overlap.

### 1.5 Typography Scale

| Class | Spec | Usage |
|---|---|---|
| `.display` | text-3xl font-bold tracking-tight | Login brand, page heroes |
| `.page-title` | text-2xl font-semibold tracking-tight | Page headings (existing, kept) |
| `.section-title` | text-lg font-semibold | Card section headings |
| `.card-title` | text-xs font-semibold uppercase tracking-wide text-slate-500 | Card header labels (existing, kept) |
| `.metric-value` | text-3xl font-bold tabular-nums | Standard stat cards |
| `.metric-hero` | text-4xl font-bold tabular-nums | Hero stat cards only |
| `.body-text` | text-sm leading-relaxed | Body content (existing, kept) |
| `.caption-text` | text-xs text-muted | Captions, metadata (existing, kept) |
| `.mono-label` | font-mono text-xs | Student numbers, IDs |

### 1.6 Border Radius

```
rounded-sm:   4px   — badges, pills, chips
rounded-md:   8px   — inputs, small buttons
rounded-lg:   10px  — standard buttons
rounded-xl:   12px  — cards (existing)
rounded-2xl:  16px  — modals, large panels (existing)
rounded-3xl:  20px  — hero stat cards only
```

### 1.7 Motion Tokens

```css
:root {
  --duration-fast:    120ms;   /* button states, hover fills */
  --duration-base:    200ms;   /* most transitions */
  --duration-slow:    350ms;   /* modal entrance, staggered items */
  --duration-counter: 800ms;   /* animated number counters */
  --ease-out:         cubic-bezier(0.16, 1, 0.3, 1);   /* entrances */
  --ease-in-out:      cubic-bezier(0.4, 0, 0.2, 1);    /* state changes */
}
```

**Keyframes** (added to `globals.css`):
- `fade-up` — staggered card entrance (opacity 0→1, translateY 8px→0)
- `counter-in` — metric reveal (opacity 0→1, scale 0.95→1)
- `bar-grow` — progress bar width 0→target
- `modal-in` — existing, kept

**Reduced-motion rule (production-grade requirement):**
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```
All animations degrade to instant opacity-only transitions. Interface remains fully usable — just static.

### 1.8 Chart Color System

Unified palette for every chart, graph, bar, and progress element:

| Role | Color | Hex |
|---|---|---|
| Primary series | brand-600 | #800000 |
| Secondary series | navy-300 | #5B74B8 |
| Success fill | emerald-500 | #10B981 |
| Warning fill | amber-400 | #FBBF24 |
| Danger fill | red-400 | #F87171 |
| Neutral fill | slate-300 | #CBD5E1 |
| Passing threshold line | amber-400 dashed | #FBBF24 |
| Grid lines | slate-100 | — |

**Forbidden:** No arbitrary Tailwind colors (indigo, violet, pink, cyan) in any chart or visualization. All fills reference this list — no exceptions.

---

## 2. Layout & Sidebar Architecture

### 2.1 AppShell — Responsibilities

`AppShell` is the single layout primitive. It exclusively owns:

| Responsibility | Detail |
|---|---|
| Layout | Sidebar (fixed) + content area (offset), all breakpoints |
| Route awareness | Reads `usePathname()`, computes active nav item |
| Role-based nav injection | Receives `role` prop, selects nav group config |
| Responsive state | Manages `sidebarOpen` (mobile drawer), `collapsed` (tablet) |
| Notification badge state | Receives `unreadCount`, passes to nav item |
| Reduced-motion awareness | Disables sidebar transitions if `prefers-reduced-motion` |
| Focus trap | `useFocusTrap` hook activates when mobile drawer opens |

No layout logic lives in page files or nav components.

### 2.2 Sidebar Dimensions

| Breakpoint | Width | Mode |
|---|---|---|
| Desktop ≥1024px | 240px (`w-[240px]`) | Full labeled nav |
| Tablet 768–1023px | 72px (`w-[72px]`) | Icon-only + tooltips |
| Mobile <768px | 240px slide-over | Drawer, hidden by default |

### 2.3 Sidebar Visual Design (Light treatment)

**Surface:** White, right border `border-slate-100`, `shadow-sidebar`

**Top brand block** (`px-4 py-5`, bottom border `border-slate-100`):
- Logo mark: `w-8 h-8 rounded-xl bg-brand-600 text-white font-bold text-sm`
- App name: `font-semibold text-navy-600 tracking-tight`
- Subtitle: `text-xs text-slate-400` — "Academic Audit Platform"

**Role chip** (`mx-4 mb-3`):
- `text-[10px] font-semibold uppercase tracking-widest text-brand-600 bg-brand-50 rounded-full px-2.5 py-0.5`
- Shows: "Faculty Portal" / "Admin Portal" / "Student Portal"

### 2.4 Navigation Groups

Group labels: `text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 px-4 pt-4 pb-1`

**Faculty:**
```
OVERVIEW:      Dashboard
ACADEMIC:      Classes
COMMUNICATION: Notifications [badge]
```

**Admin:**
```
OVERVIEW:    Dashboard
MANAGEMENT:  Users, Academic Years
COMMUNICATION: Notifications [badge]
```

**Student:**
```
OVERVIEW:      Dashboard
ACADEMIC:      My Exams
COMMUNICATION: Notifications [badge]
```

### 2.5 Nav Item States

**Active:**
```css
background: bg-brand-100;
color: text-brand-700 font-semibold;
box-shadow: inset 3px 0 0 #800000;   /* replaces border-l-2 */
```

**Idle:** `text-slate-500 font-medium`

**Hover:**
```css
background: bg-slate-50;
color: text-slate-800;
transform: translateX(1px);          /* micro shift */
transition: all var(--duration-base) var(--ease-out);
```

Item sizing: `px-4 py-2.5 rounded-lg mx-2 text-sm` with icon at 18px.

### 2.6 Collapsed Sidebar Intelligence (Tablet, 72px)

| Element | Behavior when collapsed |
|---|---|
| Group labels | Hidden |
| Item labels | Hidden — tooltip on hover |
| Active item | Colored dot `w-1.5 h-1.5 bg-brand-600` below icon |
| Notification badge | Mini dot `w-2 h-2` still visible |
| User block | Avatar only |
| Brand block | Logo mark only |

**Tooltip spec:** `position: absolute; left: 80px; bg-navy-600 text-white text-xs px-2.5 py-1.5 rounded-lg shadow-dropdown; opacity 0→1 on hover, 120ms`

### 2.7 Bottom User Block

Pinned to sidebar bottom with `mt-auto`:
- Initials avatar: `w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold`
- Name: `text-sm font-medium text-slate-800`
- Email: `text-xs text-slate-400 truncate`
- Actions: Account, Sign out (hover: `hover:text-danger hover:bg-red-50`)

### 2.8 Mobile Drawer Behavior

**Backdrop:** `bg-navy-900/50 backdrop-blur-sm`, z-index 40

**Drawer:** Slides from left, `translateX(-240px)→translateX(0)`, 300ms ease-out, z-index 50

**Close triggers:** Backdrop click, route change (`useEffect` on pathname), Escape key, swipe-left gesture >60px (`useSidebarSwipe` hook)

**Focus trap:** `useFocusTrap` hook — keyboard focus trapped inside drawer while open, released on close.

### 2.9 Content Area

```
Desktop:  ml-[240px]
Tablet:   ml-[72px]
Mobile:   ml-0

Standard pages:    max-w-6xl mx-auto px-6 py-8
Analytics-heavy:   max-w-7xl mx-auto px-6 py-8  (opt-in via wide prop on AppShell)
```

### 2.10 New & Deprecated Files

**New:** `AppShell.tsx`, `Sidebar.tsx`, `useSidebarSwipe.ts`, `lib/nav-config.ts`

**Deprecated:** `PlatformShell.tsx`, `AppSidebar.tsx`, `AppHeader.tsx`

**Updated layouts:** `(faculty)/layout.tsx`, `(admin)/layout.tsx`, `(student)/layout.tsx`

---

## 3. Component Library Upgrades

All components keep existing props APIs. Zero breaking changes.

### 3.1 Card

**Upgrades:**
- Add `border border-slate-100` for crispness
- `transition-shadow duration-200`
- `hoverable` prop: `hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200`
- `CardHeader` becomes flex row with `justify-between gap-3`
- New `CardFooter`: `px-5 py-3 border-t border-[--color-border-subtle] bg-slate-50/60 rounded-b-xl`

### 3.2 StatCard (New Component)

Implements the approved B+C dashboard pattern.

**Props:**
```ts
interface StatCardProps {
  icon: ReactNode;
  metric: string;
  label: string;
  context: string;
  trend?: string;
  trendDirection?: "up" | "down" | "neutral";
  hero?: boolean;
  iconColor?: "brand" | "navy" | "success" | "warning";
}
```

**Standard variant (B):**
```
Icon block: w-10 h-10 rounded-xl, colored by iconColor prop
Metric: text-3xl font-bold tabular-nums, animated counter on mount
Label: text-xs font-semibold uppercase tracking-wide text-slate-500
Context: text-xs text-slate-400 mt-1
Trend badge (optional): rounded-full px-2 py-0.5 text-xs
  ↑ up:      bg-emerald-50 text-emerald-700
  ↓ down:    bg-red-50 text-red-600
  → neutral: bg-slate-100 text-slate-500
```

**Hero variant (C):**
```
bg-gradient-to-br from-brand-600 to-brand-800 (or navy/emerald variants)
text-white on all elements
icon block: bg-white/20 text-white
rounded-3xl shadow-modal
metric: text-4xl (metric-hero scale)
```

### 3.3 Button

**Changes:**
- `primary`: brand-600/700/800 (was indigo)
- `focus:ring-brand-500`
- All variants: `active:scale-[0.98]` press feedback
- New variant `outline-brand`: `border-2 border-brand-600 text-brand-600 hover:bg-brand-50`
- New size `xs`: `px-2.5 py-1 text-xs`
- `disabled`: `opacity-40 pointer-events-none`

### 3.4 Badge

**Changes:**
- All variants remapped to semantic tokens (Section 1.2)
- `purple` variant removed — replaced by `info` (navy)
- New `gold` variant: `bg-gold-300/20 text-gold-500 ring-gold-300`
- New `dot` prop: renders colored dot before text label
- `transition-colors duration-[--duration-fast]` on all

### 3.5 Input & FormField

**Input changes:**
- `hover:border-slate-300`
- `focus:border-brand-400 focus:ring-2 focus:ring-brand-100` (soft glow)
- Left/right icon slots
- Error: `border-red-400 focus:ring-red-100`

**New `FormField` component:**
- Wraps Label + Input + error message
- Error: `text-xs text-red-600 mt-1.5 flex items-center gap-1`
- Required asterisk: `text-brand-600`
- Consistent spacing — pages stop managing this manually

### 3.6 Table

**Changes:**
- Wrapper: `rounded-xl overflow-hidden border border-slate-200`
- `THead`: `border-b-2 border-slate-200`
- `TH`: `px-4 py-3` comfortable / `px-3 py-2` compact; `first:pl-5 last:pr-5`
- `TR` body: `hover:bg-brand-50/40 transition-colors duration-[--duration-fast]`
- `TD`: `border-b border-[--color-border-subtle]`; last row has no border
- **Density prop:** `"comfortable"` (default) | `"compact"` (admin pages only)
- Rank styling: #1 gold-400, #2 slate-400, #3 amber-600

### 3.7 Modal

**Changes:**
- Backdrop: `bg-navy-900/50 backdrop-blur-sm`
- Panel: `shadow-modal`, size variants (sm=400px, md=560px, lg=720px)
- `CardFooter`-style footer slot: `bg-slate-50/60 rounded-b-2xl`
- Focus trap: `useFocusTrap` hook (same as sidebar drawer)
- Exit animation: reverse modal-in + backdrop fade-out

### 3.8 EmptyState (New Component)

```ts
interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  message: string;
  action?: ReactNode;   // optional Button
}
```

Layout: `py-16 flex flex-col items-center text-center`
Icon container: `w-14 h-14 rounded-2xl bg-slate-100`

**Rule:** Empty states must never appear alongside partial data in the same section. If `records.length === 0` → EmptyState. If `records.length > 0` → render data only, no empty hint. Sparse data renders as-is with an explanatory caption if needed.

### 3.9 Skeleton Loaders

**New composed patterns:**
- `<StatCardSkeleton />` — mirrors StatCard anatomy
- `<TableRowSkeleton />` — 5 cells of varying widths
- `<CardSkeleton />` — header bar + 3 body lines

Each skeleton mirrors real component layout exactly — no layout shift on load.

---

## 4. Dashboard Patterns

### 4.1 Universal Dashboard Rules

1. Every dashboard opens with a personalized, time-aware greeting header
2. Stat cards always appear first — above all other content
3. Hero card (gradient) = maximum 1 per dashboard
4. All stat card counters animate on mount (800ms, ease-out, respects reduced-motion)
5. Dashboard sections stagger in: 0 / 80 / 160 / 200 / 240ms delays
6. No section taller than ~320px without internal scroll
7. Empty states always show a helpful next-action, never just a message
8. All dashboards use `max-w-7xl` canvas

### 4.2 Visual Scanning Anchors (All Cards)

Three tiers — must never swap roles:

| Tier | Element | Spec |
|---|---|---|
| 1 — Dominant | Primary metric | text-3xl+ font-bold — first thing the eye lands on |
| 2 — Anchor | Section/card title | text-xs font-semibold uppercase — sticky in CardHeader |
| 3 — Supporting | Labels, captions | text-xs text-muted — never carries primary information |

CardHeaders are `position: sticky top-0` within scroll containers with `bg-white/95 backdrop-blur-sm`.

### 4.3 Dashboard Header Pattern

```
Good [morning/afternoon/evening], [First Name]
[Weekday, Month Day] · [Active Academic Year]     [Quick action buttons]
```

Time-aware: "Working late," for 9pm–5am.

### 4.4 Faculty Dashboard Layout

```
Row 1: [HERO: Pass Rate] [Classes] [Exams] [In Progress] [Avg Score]  — grid-cols-5
Row 2: [Needs Attention] [Topic Weakness]                              — grid-cols-2
Row 3: [Recent Submissions]                                            — full width
```

Hero: `bg-gradient-to-br from-brand-600 to-brand-800`, trophy icon, pass rate metric.

### 4.5 Admin Dashboard Layout

```
Row 1: [HERO: Total Students] [Faculty] [Classes] [Exams] [Submitted]  — grid-cols-5
Row 2: [Exam Status] [Faculty Activity] [Spotlight Issues]              — grid-cols-3
Row 3: [Recent Submissions]                                             — full width
```

Hero: `bg-gradient-to-br from-navy-600 to-navy-800`, users icon, student count.

### 4.6 Student Dashboard Layout

```
Row 1: [HERO: Overall Average] [Exams Taken] [Passed] [Failed]  — grid-cols-4
Row 2: [Latest Result] [Performance Summary]                     — grid-cols-2
Row 3: [Score Trend]                                             — full width (if data)
```

Hero dynamic gradient: emerald if avg ≥75%, brand-red if <75%.

### 4.7 Empty State Content by Section

| Section | Icon | Title | Action |
|---|---|---|---|
| No submissions | clipboard | "No submissions recorded" | — |
| No topic data | bar-chart | "Add topics to questions to see breakdown" | Link to questions |
| No exams | document | "No exams created yet" | "Create exam" |
| No faculty | users | "No faculty accounts yet" | "Add faculty" |
| No issues | check-circle | "No issues detected" | — |
| Student no results | academic-cap | "Results appear after faculty records scores" | — |

### 4.8 Stagger Animation Timing

```
Dashboard header:  delay-0ms
Stat card row:     delay-80ms   (all cards together)
Row 2 left:        delay-160ms
Row 2 right:       delay-200ms
Row 3:             delay-240ms
Counters/bars:     card delay + 50ms offset
```

---

## 5. Page-by-Page Propagation

### 5.1 Cross-Cutting Patterns (All Pages)

**Breadcrumbs:**
- Max 4 visible levels: `Root / Section / Page / Current`
- Deeper paths collapse intermediate nodes to `…`
- Mobile <640px: always collapse to 2 levels (`… / Current`)
- Current page is NEVER collapsed
- Format: `text-sm`, slate-400 ancestors (linked), slate-700 current (plain)

**Page headers:** Title + sub-line + right-aligned actions (max 2). `mb-6` before first content.

**Loading:** Skeleton layouts via Suspense boundaries. No generic spinners.

**Error states:** Amber alert banner (network), EmptyState (not found), redirect (forbidden).

**Form validation:** Inline via FormField only. No alert() or toast for validation. Submit disabled while pending.

**Success feedback:** Inline emerald check + message. Clears after 3 seconds.

**Action hierarchy in tables and lists:**
- Primary action: always visible, `variant="primary"` or styled link
- Secondary actions: always visible, `variant="ghost"`
- Destructive actions: `opacity-0 group-hover:opacity-100` — only visible on row hover
- Exception: if destructive is the only action, show at 60% opacity always

### 5.2 Login Page

Two-column layout on desktop (≥768px):
- **Left panel (40%):** `bg-gradient-to-br from-brand-600 to-navy-600`, logo mark, app name, institution name, subtle diagonal pattern overlay at 5% opacity
- **Right panel (60%):** `bg-[--color-surface]`, centered form card `shadow-modal px-8 py-10`, upgraded FormField components
- **Mobile:** Single column, brand panel collapses to compact top bar (h-32)

### 5.3 Faculty: Classes List

Grid of hoverable class cards (`grid-cols-2 sm:grid-cols-3`). Each card: class code (mono-label) + status badge, class name, student/exam counts, "View class" in CardFooter.

### 5.4 Faculty: Class Detail

Two sections: Exams card + Students card. Exam rows show status dot badge, question count, action buttons. Students table uses compact density.

### 5.5 Faculty: New Exam Form

Single centered column, `max-w-2xl`. Form wrapped in Card. All fields via FormField. CardFooter: Cancel + Create.

### 5.6 Faculty: Questions Editor

Upgraded table with inline expand panel for add/edit. Columns: # | Question | Topic | Correct | Actions. Bulk action bar on selection. EmptyState with "Add First Question" CTA.

### 5.7 Faculty: OMR Roster

Status summary bar (4 compact chips): Matched / Unmatched / Flagged / Blank. Table with dot badges per status, amber-50 row background for flagged/unmatched rows. OmrFixPanel: token swap only (indigo→brand-600). Existing OMR answer grid column-order fix (Q1–25 / Q26–50 / Q51–75) is already implemented and must be preserved as-is.

### 5.8 Faculty: Exam Results

StatCards row (4 cards) with Pass Rate as hero. Score Distribution chart (brand-600 passing bars, animated). Topic Breakdown bars (animated, color-coded by threshold). Results table with rank styling and color-coded scores. Export CSV as secondary button.

### 5.9 Faculty: Attempt Review

Two-column: Answer Grid (60%) + sticky Feedback panel (40%). Answer bubbles: emerald=correct, red=incorrect, slate=blank. Score hero in page header.

### 5.10 Admin: Users

Tabs (Faculty | Students) with underline indicator. Faculty table: Name, Email, Classes, Exams, Actions. Student table: Student#, Name, Email, Program, Actions. Both use compact density. Search bar above each table.

### 5.11 Admin: Academic Years

Card list. Active year: brand-50 background + brand-200 left border. Activate button: `outline-brand` variant. Inline confirmation (no modal needed).

### 5.12 Student: My Exams

Filter row (All / Passed / Failed ghost toggles, client-side). Stacked exam cards: title, score (color-coded), PASSED/FAILED dot badge, date. "View Result →" in CardFooter.

### 5.13 Student: Exam Attempt Detail

Score hero `text-5xl font-bold`. Answer breakdown grouped by topic. Correct rows `bg-emerald-50/40`, incorrect rows `bg-red-50/40`. Summary: correct/incorrect/blank counts.

### 5.14 Student: Notifications

Unread items: `bg-brand-50/30` background + brand-600 dot indicator. Read items: white. "Mark all read" ghost button. Dot transitions from brand to slate on read (200ms).

### 5.15 Account: Profile & Change Password

Large initials avatar `w-20 h-20 rounded-2xl bg-navy-600`. Role chip matching sidebar. Info card with read-only fields. Change Password: FormField components, inline success message.

---

## 6. New Files Summary

| File | Type | Purpose |
|---|---|---|
| `src/components/AppShell.tsx` | New | Main layout shell, replaces PlatformShell |
| `src/components/Sidebar.tsx` | New | Sidebar with grouped nav, role-aware |
| `src/hooks/useSidebarSwipe.ts` | New | Swipe-to-close gesture |
| `src/hooks/useFocusTrap.ts` | New | Focus trap for drawer and modals |
| `src/lib/nav-config.ts` | New | Nav group definitions per role |
| `src/components/ui/StatCard.tsx` | New | Dashboard metric card (B+C pattern) |
| `src/components/ui/FormField.tsx` | New | Label + Input + error wrapper |
| `src/components/EmptyState.tsx` | New | Unified empty state component |

**Deprecated (kept temporarily, replaced by AppShell):**
- `src/components/PlatformShell.tsx`
- `src/components/AppSidebar.tsx`
- `src/components/AppHeader.tsx`

---

## 7. Implementation Phases

### Phase 1 — Design System Foundation
- Update `tailwind.config.ts` (new color palette, shadows, radius)
- Update `globals.css` (CSS custom properties, keyframes, reduced-motion rule)
- Upgrade all UI components: Card, Button, Badge, Input, Table
- Build new components: StatCard, FormField, EmptyState, Skeleton patterns
- Build AppShell + Sidebar with all responsive behavior
- Build hooks: useSidebarSwipe, useFocusTrap
- Create nav-config.ts

### Phase 2 — Dashboard Showcase
- Faculty Dashboard
- Admin Dashboard
- Student Dashboard

### Phase 3 — All Remaining Pages
- Login page
- All Faculty pages (Classes, Exams, Questions, OMR, Results, Attempts, Notifications)
- All Admin pages (Users, Academic Years)
- All Student pages (Exams list, Attempt detail, Notifications)
- Account pages (Profile, Change Password)
