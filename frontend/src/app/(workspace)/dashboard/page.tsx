"use client";

import Image from "next/image";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clearAuth, getAccessToken, getStoredUser } from "@/lib/auth";
import { apiRequest } from "@/lib/api";
import AiAssistantPanel from "@/components/ai-assistant-panel";
import DailyDashboard from "@/components/daily-dashboard";
import {
  CalendarSkeleton,
  DashboardOverviewSkeleton,
  TaskListSkeleton,
  useDelayedLoading,
} from "@/components/loading-skeletons";
import { useWorkspaceLayout } from "@/components/workspace-layout";
import PlannedView from "@/components/planned-view";
import TaskEditorDialog from "@/components/task-editor-dialog";
import TaskActionButton from "@/components/task-action-button";
import TaskUndoToast from "@/components/task-undo-toast";
import type { TaskFormValues } from "@/components/task-form-fields";
import { plannedQueryKey } from "@/lib/planned-query";
import { dashboardOverviewQueryPrefix } from "@/lib/dashboard-query";
import {
  addCalendarDays,
  formatDateInTimezone,
  formatTimeOfDay,
  getLocalDateInTimezone,
  normalizeTimeZone,
} from "@/lib/time-zone";

type Task = {
  id: string;
  title: string;
  description: string | null;
  completed: boolean;
  priority: "low" | "medium" | "high";
  dueDate: string | null;
  dueTime: string | null;
  isOverdue: boolean;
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
    moon: (
      <path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z" />
    ),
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
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    user,
    dashboardView: activeView,
    setOpenTasksCount,
  } = useWorkspaceLayout();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [undoTask, setUndoTask] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [undoSaving, setUndoSaving] = useState(false);
  const [savingTaskId, setSavingTaskId] = useState("");
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState("");
  const assistantTriggerRef = useRef<HTMLButtonElement>(null);
  const showSessionSkeleton = useDelayedLoading(!user);
  const showCalendarSkeleton = useDelayedLoading(loading);

  const notifyTaskCompleted = useCallback((task: { id: string; title: string }) => {
    setUndoTask({ id: task.id, title: task.title });
  }, []);

  const dismissUndo = useCallback(() => setUndoTask(null), []);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const page = await apiRequest<TaskPage>("/tasks?page=1&limit=100");
      setTasks(page.data);
      setOpenTasksCount(page.data.filter((task) => !task.completed).length);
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
      const timeZone = normalizeTimeZone(user?.timeZone ?? storedUser.timeZone);
      const today = getLocalDateInTimezone(new Date(), timeZone);
      setCalendarMonth(today.slice(0, 7));
      setSelectedCalendarDate(today);
      if (activeView === "calendar") void loadTasks();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [activeView, router, loadTasks, user?.timeZone]);

  async function completeTask(task: Task) {
    setError("");
    setSavingTaskId(task.id);
    try {
      await apiRequest<Task>(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: !task.completed }),
      });
      if (!task.completed) notifyTaskCompleted(task);
      if (user) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: plannedQueryKey(user.id),
          }),
          queryClient.invalidateQueries({
            queryKey: dashboardOverviewQueryPrefix(user.id),
          }),
        ]);
      }
      await loadTasks();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update task",
      );
    } finally {
      setSavingTaskId("");
    }
  }

  async function deleteTask(task: Task) {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`))
      return;
    setError("");
    try {
      await apiRequest<null>(`/tasks/${task.id}`, { method: "DELETE" });
      if (user) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: plannedQueryKey(user.id),
          }),
          queryClient.invalidateQueries({
            queryKey: dashboardOverviewQueryPrefix(user.id),
          }),
        ]);
      }
      await loadTasks();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not delete task",
      );
    }
  }

  async function saveTask(task: Task, values: TaskFormValues) {
    const updated = await apiRequest<Task>(`/tasks/${task.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: values.title,
        description: values.description || null,
        priority: values.priority,
        dueDate: values.dueDate || null,
        dueTime: values.dueTime || null,
      }),
    });
    setTasks((current) =>
      current.map((item) => (item.id === task.id ? updated : item)),
    );
    if (user) {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: plannedQueryKey(user.id),
        }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    }
  }

  async function undoTaskCompletion() {
    if (!undoTask || undoSaving) return;
    setUndoSaving(true);
    setError("");
    try {
      await apiRequest<Task>(`/tasks/${undoTask.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: false }),
      });
      dismissUndo();
      if (user) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: plannedQueryKey(user.id),
          }),
          queryClient.invalidateQueries({
            queryKey: dashboardOverviewQueryPrefix(user.id),
          }),
        ]);
      }
      if (activeView === "calendar") await loadTasks();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not undo task completion.",
      );
    } finally {
      setUndoSaving(false);
    }
  }

  const closeAssistant = useCallback(() => {
    setAssistantOpen(false);
    window.setTimeout(() => assistantTriggerRef.current?.focus(), 0);
  }, []);

  function changeCalendarMonth(amount: number) {
    const currentMonth =
      calendarMonth ??
      getLocalDateInTimezone(
        new Date(),
        normalizeTimeZone(user?.timeZone),
      ).slice(0, 7);
    const [year, month] = currentMonth.split("-").map(Number);
    const firstOfNextMonth = new Date(Date.UTC(year, month - 1 + amount, 1));
    const nextMonth = dateKey(firstOfNextMonth).slice(0, 7);
    setCalendarMonth(nextMonth);
    setSelectedCalendarDate(`${nextMonth}-01`);
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-background px-4 text-foreground sm:px-8">
        {showSessionSkeleton && (
          <div className="mx-auto max-w-6xl pb-12 pt-7 sm:pt-9">
            <DashboardOverviewSkeleton />
          </div>
        )}
      </main>
    );
  }

  const timeZone = normalizeTimeZone(user.timeZone);
  const localToday = getLocalDateInTimezone(new Date(), timeZone);
  const visibleCalendarMonth = calendarMonth ?? localToday.slice(0, 7);
  const visibleSelectedDate = selectedCalendarDate || localToday;
  const calendarTitle = formatDateInTimezone(
    `${visibleCalendarMonth}-01`,
    timeZone,
    { month: "long", year: "numeric" },
  );
  const [calendarYear, calendarMonthNumber] = visibleCalendarMonth
    .split("-")
    .map(Number);
  const firstOfCalendarMonth = new Date(
    Date.UTC(calendarYear, calendarMonthNumber - 1, 1),
  );
  const weekStartIndex =
    user.weekStartsOn === "monday"
      ? 1
      : user.weekStartsOn === "saturday"
        ? 6
        : 0;
  const firstWeekdayOffset =
    (firstOfCalendarMonth.getUTCDay() - weekStartIndex + 7) % 7;
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    return addCalendarDays(
      `${visibleCalendarMonth}-01`,
      index - firstWeekdayOffset,
    );
  });
  const weekDayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const orderedWeekDayLabels = [
    ...weekDayLabels.slice(weekStartIndex),
    ...weekDayLabels.slice(0, weekStartIndex),
  ];
  const selectedDateTasks = tasks.filter(
    (task) => task.dueDate?.slice(0, 10) === visibleSelectedDate,
  );
  const currentViewTitle = {
    dashboard: "Dashboard",
    calendar: "Calendar",
    planned: "Planned",
  }[activeView];

  function renderTaskRows(
    items: Task[],
    emptyTitle: string,
    emptyText: string,
  ) {
    if (loading) {
      return showCalendarSkeleton ? <TaskListSkeleton /> : null;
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
                  <p
                    className={`mt-3 inline-flex items-center gap-1.5 text-xs ${
                      task.isOverdue ? "font-medium text-danger" : "text-muted"
                    }`}
                  >
                    <SidebarIcon name="calendar" className="size-3.5" />
                    {task.isOverdue ? "Overdue · " : "Due "}
                    {formatDateInTimezone(
                      task.dueDate,
                      timeZone,
                      undefined,
                      user?.dateFormat ?? "month_day_year",
                    )}
                    {task.dueTime &&
                      ` at ${formatTimeOfDay(
                        task.dueTime,
                        user?.timeFormat ?? "twelve_hour",
                      )}`}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-1 border-t border-border pt-3 sm:border-0 sm:pt-0">
                <TaskActionButton
                  action={task.completed ? "reopen" : "complete"}
                  label={`${task.completed ? "Reopen" : "Complete"} ${task.title}`}
                  disabled={savingTaskId === task.id}
                  onClick={() => void completeTask(task)}
                />
                <TaskActionButton
                  action="edit"
                  label={`Edit ${task.title}`}
                  disabled={savingTaskId === task.id}
                  onClick={() => setEditingTask(task)}
                />
                <TaskActionButton
                  action="delete"
                  label={`Delete ${task.title}`}
                  disabled={savingTaskId === task.id}
                  onClick={() => void deleteTask(task)}
                />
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
        <div className="mx-auto max-w-6xl px-4 pb-12 pt-7 sm:px-8 sm:pt-9">
          {activeView !== "dashboard" && (
            <section className="mb-7">
              {activeView === "calendar" && (
                <p className="text-sm font-medium text-brand-blue dark:text-brand-cyan">
                  {calendarTitle}
                </p>
              )}
              <h1
                className={`text-[28px] font-semibold tracking-tight sm:text-[32px] ${
                  activeView === "calendar" ? "mt-1.5" : ""
                }`}
              >
                {currentViewTitle}
              </h1>
            </section>
          )}

          {error && (
            <p
              role="alert"
              className="mb-5 rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
            >
              {error}
            </p>
          )}

          {activeView === "dashboard" && (
            <DailyDashboard
              user={user}
              onTaskCompleted={notifyTaskCompleted}
            />
          )}

          {activeView === "planned" && (
            <PlannedView
              user={user}
              onTaskCompleted={notifyTaskCompleted}
            />
          )}

          {activeView === "calendar" &&
            (loading ? (
              showCalendarSkeleton ? (
                <CalendarSkeleton />
              ) : null
            ) : (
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
                        setCalendarMonth(localToday.slice(0, 7));
                        setSelectedCalendarDate(localToday);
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
                  {orderedWeekDayLabels.map((day) => (
                    <div
                      key={day}
                      className="px-1 py-2 text-center text-xs font-medium text-muted sm:py-3"
                    >
                      <span className="sm:hidden">{day.slice(0, 1)}</span>
                      <span className="hidden sm:inline">{day}</span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7">
                  {calendarDays.map((key) => {
                    const dayTasks = tasks.filter(
                      (task) => task.dueDate?.slice(0, 10) === key,
                    );
                    const inMonth = key.startsWith(`${visibleCalendarMonth}-`);
                    const selected = key === visibleSelectedDate;
                    const dayOfMonth = Number(key.slice(8, 10));
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedCalendarDate(key)}
                        aria-pressed={selected}
                        aria-label={`${formatDateInTimezone(key, timeZone, {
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
                          {dayOfMonth}
                        </span>
                        {dayTasks.length > 0 && (
                          <span className="mt-1 block truncate text-[10px] font-medium text-brand-blue dark:text-brand-cyan sm:text-xs">
                            <span className="mr-1 inline-block size-1.5 rounded-full bg-brand-azure align-middle" />
                            <span className="tabular-nums">
                              {dayTasks.length}
                            </span>{" "}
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
                    {formatDateInTimezone(
                      visibleSelectedDate,
                      timeZone,
                      undefined,
                      user.dateFormat,
                    )}
                  </h3>
                  {renderTaskRows(
                    selectedDateTasks,
                    "No tasks due this day",
                    "Choose another day or add a due date to one of your tasks.",
                  )}
                </div>
              </section>
            ))}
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
      {editingTask && (
        <TaskEditorDialog
          initialValues={{
            title: editingTask.title,
            description: editingTask.description ?? "",
            priority: editingTask.priority,
            dueDate: editingTask.dueDate ?? "",
            dueTime: editingTask.dueTime ?? "",
          }}
          onClose={() => setEditingTask(null)}
          onSave={(values) => saveTask(editingTask, values)}
        />
      )}
      <TaskUndoToast
        task={undoTask}
        saving={undoSaving}
        onUndo={() => void undoTaskCompletion()}
        onDismiss={dismissUndo}
      />
    </div>
  );
}
