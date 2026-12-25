"use client";

import { useEffect } from "react";

export default function TaskUndoToast({
  task,
  saving,
  onUndo,
  onDismiss,
}: {
  task: { id: string; title: string } | null;
  saving: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!task) return;
    const timeoutId = window.setTimeout(onDismiss, 8_000);
    return () => window.clearTimeout(timeoutId);
  }, [task, onDismiss]);

  if (!task) return null;

  return (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-[80] flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-4 rounded-lg border border-border bg-surface px-4 py-3 shadow-lg sm:left-auto sm:right-6 sm:translate-x-0"
    >
      <span className="min-w-0 flex-1 truncate text-sm">
        Completed <span className="font-medium">{task.title}</span>
      </span>
      <button
        type="button"
        disabled={saving}
        onClick={onUndo}
        className="shrink-0 text-sm font-semibold text-brand-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure dark:text-brand-cyan disabled:opacity-50"
      >
        {saving ? "Undoing…" : "Undo"}
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={onDismiss}
        aria-label="Dismiss undo message"
        className="shrink-0 text-sm text-muted hover:text-foreground disabled:opacity-50"
      >
        Dismiss
      </button>
    </div>
  );
}
