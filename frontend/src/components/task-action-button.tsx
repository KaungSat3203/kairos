"use client";

export type TaskAction = "complete" | "reopen" | "edit" | "delete";

const iconPaths: Record<TaskAction, React.ReactNode> = {
  complete: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12 2.25 2.25L15.75 9" />
    </>
  ),
  reopen: (
    <>
      <path d="M3.5 11a8.5 8.5 0 1 1 2.3 5.8" />
      <path d="M3.5 5.5V11h5.5" />
    </>
  ),
  edit: (
    <>
      <path d="m14 5 5 5" />
      <path d="M4 20h4l11-11a2.1 2.1 0 0 0-4-4L4 16v4Z" />
    </>
  ),
  delete: (
    <>
      <path d="M3.5 6.5h17M9 6.5V4h6v2.5m3 0-.8 13h-10.4l-.8-13" />
      <path d="M10 10v6m4-6v6" />
    </>
  ),
};

const colorClasses: Record<TaskAction, string> = {
  complete:
    "text-brand-blue hover:bg-brand-azure/10 dark:text-brand-cyan",
  reopen: "text-success hover:bg-success/10",
  edit: "text-secondary hover:bg-background hover:text-foreground",
  delete: "text-muted hover:bg-danger-surface hover:text-danger",
};

export default function TaskActionButton({
  action,
  label,
  disabled = false,
  onClick,
}: {
  action: TaskAction;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex size-9 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-50 ${colorClasses[action]}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-4"
      >
        {iconPaths[action]}
      </svg>
    </button>
  );
}
