"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { clearAuth, getAccessToken, getStoredUser } from "@/lib/auth";
import { apiRequest } from "@/lib/api";
import AiAssistantPanel from "@/components/ai-assistant-panel";
import { useWorkspaceLayout } from "@/components/workspace-layout";

type Task = {
  id: string;
  title: string;
  description: string | null;
  completed: boolean;
  priority: "low" | "medium" | "high";
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
};

type TaskPage = {
  data: Task[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

const fieldClassName =
  "mt-2 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20";

function SidebarIcon({
  name,
  className = "size-5",
}: {
  name:
    | "dashboard"
    | "calendar"
    | "todo"
    | "sidebar"
    | "sun"
    | "moon"
    | "refresh"
    | "previous"
    | "next"
    | "plus";
  className?: string;
}) {
  const paths: Record<typeof name, React.ReactNode> = {
    dashboard: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="4" rx="1.5" />
        <rect x="13.5" y="10.5" width="7" height="10" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      </>
    ),
    calendar: (
      <>
        <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
        <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
      </>
    ),
    todo: (
      <>
        <rect x="4" y="3.5" width="16" height="17" rx="2" />
        <path d="m7.5 9 1.5 1.5L12 7.5m-4.5 7H16m-8.5 3h7" />
      </>
    ),
    sidebar: (
      <>
        <rect x="3.5" y="4" width="17" height="16" rx="2" />
        <path d="M9 4v16" />
      </>
    ),
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2m0 15v2m9.5-9.5h-2m-15 0h-2m16.22-6.72-1.42 1.42M6.7 17.3l-1.42 1.42m13.44 0L17.3 17.3M6.7 6.7 5.28 5.28" />
      </>
    ),
    moon: <path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z" />,
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
      </>
    ),
    previous: <path d="m15 18-6-6 6-6" />,
    next: <path d="m9 18 6-6-6-6" />,
    plus: <path d="M12 5v14m7-7H5" />,
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const {
    user,
    dashboardView: activeView,
    setOpenTasksCount,
  } = useWorkspaceLayout();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Task["priority"]>("medium");
  const [dueDate, setDueDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState("");
  const assistantTriggerRef = useRef<HTMLButtonElement>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const page = await apiRequest<TaskPage>("/tasks?page=1&limit=100");
      setTasks(page.data);
      setOpenTasksCount(
        page.data.filter((task) => !task.completed).length,
      );
    } catch (requestError) {
      if (
        requestError instanceof Error &&
        requestError.message === "Unauthorized"
      ) {
        clearAuth();
        router.replace("/login");
        return;
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not load tasks",
      );
    } finally {
      setLoading(false);
    }
  }, [router, setOpenTasksCount]);

  useEffect(() => {
    const storedUser = getStoredUser();
    if (!getAccessToken() || !storedUser) {
      router.replace("/login");
      return;
    }
    const timeoutId = window.setTimeout(() => {
      const today = new Date();
      setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
      setSelectedCalendarDate(dateKey(today));
      void loadTasks();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [router, loadTasks]);

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiRequest<Task>("/tasks", {
        method: "POST",
        body: JSON.stringify({
          title,
          description: description || undefined,
          priority,
          dueDate: dueDate || undefined,
        }),
      });
      setTitle("");
      setDescription("");
      setPriority("medium");
      setDueDate("");
      await loadTasks();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not create task",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function completeTask(task: Task) {
    setError("");
    try {
      await apiRequest<Task>(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: !task.completed }),
      });
      await loadTasks();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update task",
      );
    }
  }

  async function deleteTask(task: Task) {
    setError("");
    try {
      await apiRequest<null>(`/tasks/${task.id}`, { method: "DELETE" });
      await loadTasks();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not delete task",
      );
    }
  }

  const closeAssistant = useCallback(() => {
    setAssistantOpen(false);
    window.setTimeout(() => assistantTriggerRef.current?.focus(), 0);
  }, []);

  function changeCalendarMonth(amount: number) {
    setCalendarMonth(
      (month) => {
        const current = month ?? new Date();
        return new Date(current.getFullYear(), current.getMonth() + amount, 1);
      },
    );
    setSelectedCalendarDate((selected) => {
      const current = selected
        ? new Date(`${selected}T00:00:00`)
        : (calendarMonth ?? new Date());
      return dateKey(
        new Date(current.getFullYear(), current.getMonth() + amount, 1),
      );
    });
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
        <p className="text-sm text-secondary">Checking session...</p>
      </main>
    );
  }

  const openTasks = tasks.filter((task) => !task.completed);
  const completedTasks = tasks.filter((task) => task.completed);
  const taskCount = tasks.length;
  const visibleCalendarMonth = calendarMonth ?? new Date(2000, 0, 1);
  const visibleSelectedDate =
    selectedCalendarDate || dateKey(visibleCalendarMonth);
  const calendarTitle = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
  }).format(visibleCalendarMonth);
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const firstOfMonth = new Date(
      visibleCalendarMonth.getFullYear(),
      visibleCalendarMonth.getMonth(),
      1,
    );
    return new Date(
      firstOfMonth.getFullYear(),
      firstOfMonth.getMonth(),
      index - firstOfMonth.getDay() + 1,
    );
  });
  const selectedDateTasks = tasks.filter(
    (task) => task.dueDate?.slice(0, 10) === visibleSelectedDate,
  );
  const currentViewTitle = {
    dashboard: "Dashboard",
    calendar: "Calendar",
    todo: "To do",
  }[activeView];

  function renderTaskRows(items: Task[], emptyTitle: string, emptyText: string) {
    if (loading) {
      return (
        <div
          role="status"
          className="rounded-xl border border-border bg-surface p-6 text-sm text-secondary"
        >
          <span className="inline-flex items-center gap-3">
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-brand-azure/20 border-t-brand-azure motion-reduce:animate-none"
            />
            Loading your tasks...
          </span>
        </div>
      );
    }

    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-brand-azure/10 text-brand-blue dark:text-brand-cyan">
            <SidebarIcon name="todo" />
          </span>
          <h3 className="mt-4 text-base font-semibold">{emptyTitle}</h3>
          <p className="mx-auto mt-1 max-w-xs text-sm text-secondary">
            {emptyText}
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {items.map((task) => (
          <article
            key={task.id}
            className={`group rounded-xl border border-border bg-surface p-4 transition-colors hover:border-brand-azure/40 sm:p-5 ${
              task.completed ? "opacity-75" : ""
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className={`break-words text-[15px] font-semibold ${
                      task.completed
                        ? "text-muted line-through"
                        : "text-foreground"
                    }`}
                  >
                    {task.title}
                  </h3>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize ${
                      task.priority === "high"
                        ? "bg-warning/15 text-warning"
                        : task.priority === "medium"
                          ? "bg-brand-azure/10 text-brand-blue dark:text-brand-cyan"
                          : "bg-background text-secondary"
                    }`}
                  >
                    {task.priority} priority
                  </span>
                </div>
                {task.description && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-secondary">
                    {task.description}
                  </p>
                )}
                {task.dueDate && (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
                    <SidebarIcon name="calendar" className="size-3.5" />
                    Due {task.dueDate}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2 border-t border-border pt-3 sm:border-0 sm:pt-0">
                <button
                  type="button"
                  onClick={() => void completeTask(task)}
                  aria-label={
                    task.completed
                      ? `Reopen ${task.title}`
                      : `Complete ${task.title}`
                  }
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
                    task.completed
                      ? "border-border text-secondary hover:bg-background hover:text-foreground"
                      : "border-brand-azure/30 text-brand-blue hover:bg-brand-azure/10 dark:text-brand-cyan"
                  }`}
                >
                  {task.completed ? "Reopen" : "Complete"}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteTask(task)}
                  aria-label={`Delete ${task.title}`}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-muted transition hover:bg-danger-surface hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                >
                  Delete
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="min-w-0">
        <header className="flex h-14 items-center justify-between border-b border-border bg-surface px-5 sm:px-8">
          <p className="truncate text-sm font-medium text-secondary">{currentViewTitle}</p>
          <Link
            href="/chat"
            className="rounded-md text-sm font-medium text-brand-blue hover:text-brand-indigo focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure dark:text-brand-cyan"
          >
            Open AI assistant
          </Link>
        </header>

        <div className="mx-auto max-w-6xl px-4 pb-12 pt-7 sm:px-8 sm:pt-9">
          <section className="mb-7">
            <p className="text-sm font-medium text-brand-blue dark:text-brand-cyan">
              {activeView === "dashboard"
                ? "Your personal workspace"
                : activeView === "calendar"
                  ? calendarTitle
                  : "Keep your next steps in view"}
            </p>
            <h1 className="mt-1.5 text-[28px] font-semibold tracking-tight sm:text-[32px]">
              {activeView === "dashboard"
                ? `Good to see you, ${user.name}.`
                : currentViewTitle}
            </h1>
            {activeView === "dashboard" && (
              <p className="mt-2 text-sm text-secondary">
                {loading
                  ? "Getting your tasks ready..."
                  : openTasks.length === 0
                    ? "You’re all caught up. What would you like to focus on?"
                    : `You have ${openTasks.length} ${
                        openTasks.length === 1 ? "task" : "tasks"
                      } in progress.`}
              </p>
            )}
            {activeView === "todo" && (
              <p className="mt-2 text-sm text-secondary">
                {openTasks.length} open{" "}
                {openTasks.length === 1 ? "task" : "tasks"} to work through.
              </p>
            )}
            {activeView === "calendar" && (
              <p className="mt-2 text-sm text-secondary">
                Tasks with due dates, arranged by day.
              </p>
            )}
          </section>

          {error && (
            <p
              role="alert"
              className="mb-5 rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
            >
              {error}
            </p>
          )}

          {activeView === "dashboard" && (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(280px,0.78fr)_minmax(0,1.5fr)] lg:gap-8">
              <section
                aria-labelledby="create-task-heading"
                className="rounded-xl border border-border bg-surface p-5 sm:p-6"
              >
                <div className="mb-5">
                  <h2
                    id="create-task-heading"
                    className="text-lg font-semibold tracking-tight"
                  >
                    Add a task
                  </h2>
                  <p className="mt-1 text-sm text-secondary">
                    Make room for what matters next.
                  </p>
                </div>

                <form onSubmit={createTask} className="space-y-4">
                  <label className="block text-sm font-medium">
                    Title
                    <input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      className={fieldClassName}
                      placeholder="What needs to get done?"
                      required
                      maxLength={200}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Description{" "}
                    <span className="font-normal text-muted">(optional)</span>
                    <textarea
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className={`${fieldClassName} min-h-24 resize-y`}
                      placeholder="Add a few helpful details"
                      maxLength={2000}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="min-w-0 text-sm font-medium">
                      Priority
                      <select
                        value={priority}
                        onChange={(event) =>
                          setPriority(event.target.value as Task["priority"])
                        }
                        className={fieldClassName}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </label>
                    <label className="min-w-0 text-sm font-medium">
                      Due date{" "}
                      <span className="font-normal text-muted">(optional)</span>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(event) => setDueDate(event.target.value)}
                        className={fieldClassName}
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-azure px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
                        />
                        Adding task...
                      </>
                    ) : (
                      <>
                        <SidebarIcon name="plus" className="size-4" />
                        Add task
                      </>
                    )}
                  </button>
                </form>
              </section>

              <section aria-labelledby="tasks-heading" className="min-w-0">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <div>
                    <h2
                      id="tasks-heading"
                      className="text-xl font-semibold tracking-tight"
                    >
                      Your tasks{" "}
                      {!loading && (
                        <span className="text-sm font-medium tabular-nums text-muted">
                          {taskCount}
                        </span>
                      )}
                    </h2>
                    <p className="mt-1 text-sm text-secondary">
                      A clear view of what’s on your plate.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadTasks()}
                    disabled={loading}
                    className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-secondary transition hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-60"
                  >
                    <SidebarIcon
                      name="refresh"
                      className={`size-4 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`}
                    />
                    Refresh
                  </button>
                </div>
                {renderTaskRows(
                  tasks,
                  "A fresh start",
                  "Your task list is clear. Add a task when something comes to mind.",
                )}
              </section>
            </div>
          )}

          {activeView === "todo" && (
            <section aria-labelledby="todo-list-heading" className="max-w-3xl">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 id="todo-list-heading" className="text-lg font-semibold">
                  Open tasks{" "}
                  {!loading && (
                    <span className="text-sm font-medium tabular-nums text-muted">
                      {openTasks.length}
                    </span>
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => void loadTasks()}
                  disabled={loading}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-secondary transition hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-60"
                >
                  Refresh
                </button>
              </div>
              {renderTaskRows(
                openTasks,
                "Nothing waiting on you",
                "You’ve completed everything on your list. Add another task from the dashboard when you’re ready.",
              )}
              {completedTasks.length > 0 && !loading && (
                <details className="mt-6">
                  <summary className="cursor-pointer rounded-lg py-2 text-sm font-medium text-secondary marker:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure">
                    Completed tasks ({completedTasks.length})
                  </summary>
                  <div className="mt-3">
                    {renderTaskRows(
                      completedTasks,
                      "No completed tasks",
                      "Completed tasks will appear here.",
                    )}
                  </div>
                </details>
              )}
            </section>
          )}

          {activeView === "calendar" && (
            <section
              aria-label={`Calendar for ${calendarTitle}`}
              className="overflow-hidden rounded-xl border border-border bg-surface"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
                <h2 className="text-base font-semibold">{calendarTitle}</h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => changeCalendarMonth(-1)}
                    aria-label="Previous month"
                    className="rounded-md p-2 text-secondary hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                  >
                    <SidebarIcon name="previous" className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const today = new Date();
                      setCalendarMonth(today);
                      setSelectedCalendarDate(dateKey(today));
                    }}
                    className="rounded-md px-3 py-2 text-xs font-medium text-secondary hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => changeCalendarMonth(1)}
                    aria-label="Next month"
                    className="rounded-md p-2 text-secondary hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                  >
                    <SidebarIcon name="next" className="size-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-border">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                  (day) => (
                    <div
                      key={day}
                      className="px-1 py-2 text-center text-xs font-medium text-muted sm:py-3"
                    >
                      <span className="sm:hidden">{day.slice(0, 1)}</span>
                      <span className="hidden sm:inline">{day}</span>
                    </div>
                  ),
                )}
              </div>

              <div className="grid grid-cols-7">
                {calendarDays.map((day) => {
                  const key = dateKey(day);
                  const dayTasks = tasks.filter(
                    (task) => task.dueDate?.slice(0, 10) === key,
                  );
                  const inMonth =
                    day.getMonth() === visibleCalendarMonth.getMonth();
                  const selected = key === visibleSelectedDate;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedCalendarDate(key)}
                      aria-pressed={selected}
                      aria-label={`${day.toLocaleDateString("en", {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}${
                        dayTasks.length
                          ? `, ${dayTasks.length} ${
                              dayTasks.length === 1 ? "task" : "tasks"
                            } due`
                          : ""
                      }`}
                      className={`min-h-16 border-b border-r border-border p-1.5 text-left transition hover:bg-background sm:min-h-24 sm:p-2 ${
                        selected ? "bg-brand-azure/5" : ""
                      } ${inMonth ? "" : "text-muted opacity-60"}`}
                    >
                      <span
                        className={`inline-flex size-7 items-center justify-center rounded-full text-xs tabular-nums ${
                          selected
                            ? "bg-brand-azure font-semibold text-white"
                            : "text-foreground"
                        }`}
                      >
                        {day.getDate()}
                      </span>
                      {dayTasks.length > 0 && (
                        <span className="mt-1 block truncate text-[10px] font-medium text-brand-blue dark:text-brand-cyan sm:text-xs">
                          <span className="mr-1 inline-block size-1.5 rounded-full bg-brand-azure align-middle" />
                          <span className="tabular-nums">{dayTasks.length}</span>{" "}
                          <span className="hidden sm:inline">
                            {dayTasks.length === 1 ? "task" : "tasks"}
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-border px-4 py-5 sm:px-5">
                <h3 className="mb-3 text-sm font-semibold">
                  {new Date(`${visibleSelectedDate}T00:00:00`).toLocaleDateString(
                    "en",
                    { weekday: "long", month: "long", day: "numeric" },
                  )}
                </h3>
                {renderTaskRows(
                  selectedDateTasks,
                  "No tasks due this day",
                  "Choose another day or add a due date to one of your tasks.",
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      <button
        ref={assistantTriggerRef}
        type="button"
        onClick={() => setAssistantOpen(true)}
        aria-label="Open Kairos AI assistant"
        aria-controls="ai-assistant-panel"
        aria-expanded={assistantOpen}
        aria-hidden={assistantOpen}
        tabIndex={assistantOpen ? -1 : 0}
        title="Open AI assistant"
        className={`fixed bottom-8 right-0 z-30 flex size-12 items-center justify-center rounded-l-full rounded-r-none border border-r-0 border-border bg-surface p-1 shadow-md transition-colors duration-150 hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure motion-reduce:transition-none ${
          assistantOpen ? "pointer-events-none opacity-0" : ""
        }`}
      >
        <Image
          src="/Kairos.svg"
          alt=""
          width={935}
          height={995}
          priority
          className="size-8 object-contain"
        />
      </button>
      <AiAssistantPanel open={assistantOpen} onClose={closeAssistant} />
    </div>
  );
}
