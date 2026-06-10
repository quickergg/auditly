"use client";
import { Button } from "@/components/ui/Button";

interface Props {
  open: boolean;
  blankCount: number;
  totalItems: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SubmitConfirmModal({ open, blankCount, totalItems, onConfirm, onCancel }: Props) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="submit-modal-title" className="w-full max-w-sm bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in">
        <div className="px-6 py-5">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 dark:bg-brand-900/30">
              <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 id="submit-modal-title" className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Submit &amp; Score</h3>
              <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">Scoring is final and cannot be undone.</p>
              {blankCount > 0 && (
                <p className="mt-3 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {blankCount} of {totalItems} answer{blankCount !== 1 ? "s" : ""} left blank — blank answers score 0.
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="px-6 pb-5 flex items-center gap-3 justify-end border-t border-slate-50 dark:border-zinc-700 pt-4">
          <Button variant="ghost" onClick={onCancel}>Go back</Button>
          <Button onClick={onConfirm}>Submit &amp; Score</Button>
        </div>
      </div>
    </div>
  );
}
