"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import type { AuthUser } from "@/lib/auth";
import { useWorkspaceLayout } from "@/components/workspace-layout";
import {
  DashboardOverviewSkeleton,
  useDelayedLoading,
} from "@/components/loading-skeletons";
import TaskFormFields, {
  type TaskFormValues,
} from "@/components/task-form-fields";
import {
  dashboardOverviewQueryKey,
  dashboardOverviewQueryPrefix,
  dashboardToday,
  type DashboardEvent,
  type DashboardOverview,
  type DashboardTask,
} from "@/lib/dashboard-query";
import {
  formatDateInTimezone,
  formatTimeInTimezone,
  formatTimeOfDay,
  getGreetingInTimezone,
  normalizeTimeZone,
} from "@/lib/time-zone";
import { plannedQueryKey } from "@/lib/planned-query";

const fieldClassName =
  "mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20";

function DashboardIcon({
  name,
  className = "size-4",
}: {
  name: "check" | "plus" | "calendar" | "clock" | "arrow";
  className?: string;
}) {
  const paths = {
    check: <path d="m5 12 4 4L19 6" />,
    plus: <path d="M12 5v14m7-7H5" />,
    calendar: (
      <>
        <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
        <path d="M7.5 3.5v3m9-3v3m-13 3h17" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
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

export default function DailyDashboard({
  user,
  onTaskCompleted,
}: {
  user: AuthUser;
  onTaskCompleted: (task: { id: string; title: string }) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setOpenTasksCount } = useWorkspaceLayout();
  const [today, setToday] = useState("");
  const [greeting, setGreeting] = useState<string | null>(null);
  useEffect(() => {
    const updateToday = () => {
      const currentDate = dashboardToday(user.timeZone);
      setToday((previousDate) =>
        previousDate === currentDate ? previousDate : currentDate,
      );
      setGreeting(getGreetingInTimezone(new Date(), user.timeZone));
    };
    const timeoutId = window.setTimeout(updateToday, 0);
    const intervalId = window.setInterval(updateToday, 60_000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [user.timeZone]);
  const queryKey = dashboardOverviewQueryKey(user.id, today);
  const {
    data: overview,
    error,
    isPending,
    isFetching,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => apiRequest<DashboardOverview>("/dashboard/overview"),
    enabled: Boolean(today),
  });
  const showOverviewSkeleton = useDelayedLoading(isPending);
  const [dialog, setDialog] = useState<"task" | "event" | null>(null);
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingTaskId, setSavingTaskId] = useState("");
  const [taskForm, setTaskForm] = useState<TaskFormValues>({
    title: "",
    description: "",
    priority: "medium",
    dueDate: "",
    dueTime: "",
  });
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventStartAt, setEventStartAt] = useState("");
  const [eventEndAt, setEventEndAt] = useState("");

  function changeTaskForm(field: keyof TaskFormValues, value: string) {
    setTaskForm((current) => {
      if (field === "priority") {
        return {
          ...current,
          priority: value as TaskFormValues["priority"],
        };
      }
      if (field === "dueDate") {
        return {
          ...current,
          dueDate: value,
          dueTime: value ? current.dueTime : "",
        };
      }
      return { ...current, [field]: value };
    });
  }

  const refreshOverview = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: dashboardOverviewQueryPrefix(user.id),
      }),
      queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
    ]);
  };

  async function completeTask(task: DashboardTask) {
    setSavingTaskId(task.id);
    setActionError("");
    try {
      await apiRequest(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: !task.completed }),
      });
      if (!task.completed) onTaskCompleted(task);
      await refreshOverview();
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update this task.",
      );
    } finally {
      setSavingTaskId("");
    }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      await apiRequest("/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: taskForm.title,
          description: taskForm.description || null,
          priority: taskForm.priority,
          dueDate: taskForm.dueDate || null,
          dueTime: taskForm.dueTime || null,
        }),
      });
      setTaskForm({
        title: "",
        description: "",
        priority: "medium",
        dueDate: "",
        dueTime: "",
      });
      setDialog(null);
      await refreshOverview();
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Could not create this task.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      await apiRequest("/events", {
        method: "POST",
        body: JSON.stringify({
          title: eventTitle,
          description: eventDescription || undefined,
          startAt: eventStartAt,
          endAt: eventEndAt,
        }),
      });
      setEventTitle("");
      setEventDescription("");
      setEventStartAt("");
      setEventEndAt("");
      setDialog(null);
      await refreshOverview();
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Could not create this event.",
      );
    } finally {
      setSaving(false);
    }
  }

  function openPlannedItem(item: DashboardTask | DashboardEvent) {
    const params = new URLSearchParams({
      view: "planned",
      itemType: item.type,
      itemId: item.id,
    });
    router.push(`/dashboard?${params.toString()}`);
  }

  const displayedError =
    actionError ||
    (error instanceof Error
      ? error.message
      : error
        ? "Could not load your daily overview."
        : "");
  const date = overview?.date ?? today;
  const timeZone = normalizeTimeZone(overview?.timeZone ?? user.timeZone);

  useEffect(() => {
    if (overview) setOpenTasksCount(overview.openTasksCount);
  }, [overview, setOpenTasksCount]);

  return (
    <section aria-label="Daily Command Center">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-brand-blue dark:text-brand-cyan">
            {date
              ? formatDateInTimezone(date, timeZone, undefined, user.dateFormat)
              : "Loading your local date…"}
          </p>
          <h2 className="mt-1 text-[26px] font-semibold tracking-tight sm:text-[30px]">
            {greeting ?? "Hello"}, {user.name}.
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActionError("");
              setDialog("task");
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-azure px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
          >
            <DashboardIcon name="plus" />
            Add task
          </button>
          <button
            type="button"
            onClick={() => {
              setActionError("");
              setDialog("event");
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
          >
            <DashboardIcon name="calendar" />
            Add event
          </button>
        </div>
      </header>

      {displayedError && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
        >
          <span>{displayedError}</span>
          {error && (
            <button
              type="button"
              onClick={() => void refetch()}
              className="font-semibold underline underline-offset-2"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {isPending ? (
        showOverviewSkeleton ? (
          <DashboardOverviewSkeleton />
        ) : null
      ) : overview ? (
        <>
          <section
            aria-label="Today's metrics"
            className="mb-6 grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-4"
          >
            <Metric
              label="Tasks due today"
              value={overview.summary.tasksDueToday}
            />
            <Metric
              label="Completed"
              value={overview.summary.completedTasksDueToday}
              detail={
                overview.summary.completionRate === null
                  ? "No due tasks"
                  : `${overview.summary.completionRate}% of today's due tasks`
              }
            />
            <Metric
              label="Still to do"
              value={overview.summary.tasksRemainingToday}
            />
            <Metric label="Events today" value={overview.summary.eventsToday} />
          </section>

          <section
            aria-labelledby="daily-insight-heading"
            className="mb-7 flex items-start gap-3 border-l-2 border-brand-azure pl-4 py-1"
          >
            <div className="min-w-0">
              <h3
                id="daily-insight-heading"
                className="text-xs font-semibold uppercase tracking-wide text-brand-blue dark:text-brand-cyan"
              >
                Daily insight
              </h3>
              <p className="mt-1 text-sm leading-6 text-secondary">
                {overview.dailyInsight}
              </p>
            </div>
          </section>

          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <section aria-labelledby="priorities-heading" className="min-w-0">
              <SectionHeading
                id="priorities-heading"
                title="Today's priorities"
                detail={`${overview.openTasksCount} open ${
                  overview.openTasksCount === 1 ? "task" : "tasks"
                }`}
              />
              {overview.priorityTasks.length === 0 ? (
                <EmptySection message="No open tasks. Your priorities are clear." />
              ) : (
                <ul className="divide-y divide-border">
                  {overview.priorityTasks.map((task) => (
                    <li
                      key={task.id}
                      className="flex items-start gap-3 py-3.5 first:pt-1"
                    >
                      <button
                        type="button"
                        disabled={savingTaskId === task.id}
                        onClick={() => void completeTask(task)}
                        aria-label={`Complete ${task.title}`}
                        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-transparent transition-colors hover:border-brand-azure hover:bg-brand-azure/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
                      >
                        <DashboardIcon name="check" className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openPlannedItem(task)}
                        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                      >
                        <span className="block truncate text-sm font-medium">
                          {task.title}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted">
                          <span className="capitalize">{task.priority}</span>
                          {task.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {task.isOverdue
                                  ? `Overdue · ${formatDateInTimezone(task.dueDate, timeZone, undefined, user.dateFormat)}`
                                  : task.dueDate === date
                                    ? "Due today"
                                    : `Due ${formatDateInTimezone(task.dueDate, timeZone, undefined, user.dateFormat)}`}
                                {task.dueTime
                                  ? ` at ${formatTimeOfDay(task.dueTime, user.timeFormat)}`
                                  : ""}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="space-y-8">
              <section aria-labelledby="schedule-heading">
                <SectionHeading
                  id="schedule-heading"
                  title="Today's schedule"
                  detail={formatDateInTimezone(
                    date,
                    timeZone,
                    undefined,
                    user.dateFormat,
                  )}
                />
                {overview.todayEvents.length === 0 ? (
                  <EmptySection message="Nothing scheduled today. The day is open." />
                ) : (
                  <ol className="divide-y divide-border">
                    {overview.todayEvents.map((event) => (
                      <li key={event.id} className="py-3 first:pt-1">
                        <button
                          type="button"
                          onClick={() => openPlannedItem(event)}
                          className="flex w-full items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                        >
                          <span className="mt-0.5 w-16 shrink-0 text-xs tabular-nums text-muted">
                            {formatTimeInTimezone(
                              event.startAt,
                              timeZone,
                              user.timeFormat,
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {event.title}
                            </span>
                            <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                              <span>
                                {formatTimeInTimezone(
                                  event.startAt,
                                  timeZone,
                                  user.timeFormat,
                                )}{" "}
                                –{" "}
                                {formatTimeInTimezone(
                                  event.endAt,
                                  timeZone,
                                  user.timeFormat,
                                )}
                              </span>
                              {event.isNext && (
                                <span className="rounded bg-brand-azure/10 px-1.5 py-0.5 font-medium text-brand-blue dark:text-brand-cyan">
                                  Next
                                </span>
                              )}
                              {event.currentStatus === "in-progress" && (
                                <span className="text-success">
                                  In progress
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section aria-labelledby="upcoming-heading">
                <SectionHeading
                  id="upcoming-heading"
                  title="Coming up"
                  detail="Next commitments"
                />
                {overview.upcomingItems.length === 0 ? (
                  <EmptySection message="No upcoming deadlines or events." />
                ) : (
                  <ul className="divide-y divide-border">
                    {overview.upcomingItems.map((item) => (
                      <li
                        key={`${item.type}-${item.id}`}
                        className="py-3 first:pt-1"
                      >
                        <button
                          type="button"
                          onClick={() => openPlannedItem(item)}
                          className="flex w-full items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                        >
                          <DashboardIcon
                            name={item.type === "event" ? "clock" : "arrow"}
                            className="mt-0.5 size-4 shrink-0 text-muted"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {item.title}
                            </span>
                            <span className="mt-1 block text-xs text-muted">
                              {item.type === "event"
                                ? `${formatDateInTimezone(item.date, timeZone, undefined, user.dateFormat)} · ${formatTimeInTimezone(item.startAt, timeZone, user.timeFormat)}`
                                : item.date
                                  ? `Task deadline · ${formatDateInTimezone(item.date, timeZone, undefined, user.dateFormat)}${item.dueTime ? ` at ${formatTimeOfDay(item.dueTime, user.timeFormat)}` : ""}`
                                  : "Task without a due date"}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
          {isFetching && (
            <p role="status" className="mt-5 text-xs text-muted">
              Updating your overview…
            </p>
          )}
        </>
      ) : null}

      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving)
              setDialog(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-create-title"
            aria-describedby="quick-create-description"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-surface-elevated p-6 shadow-xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-azure/10 text-brand-blue dark:text-brand-cyan">
                  <DashboardIcon
                    name={dialog === "task" ? "plus" : "calendar"}
                    className="size-[18px]"
                  />
                </span>
                <div className="min-w-0">
                  <h2 id="quick-create-title" className="text-lg font-semibold">
                    {dialog === "task" ? "Add a task" : "Schedule an event"}
                  </h2>
                  <p
                    id="quick-create-description"
                    className="mt-1 text-sm leading-5 text-secondary"
                  >
                    {dialog === "task"
                      ? "Capture something you want to get done."
                      : "Add a time to your schedule."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDialog(null)}
                disabled={saving}
                aria-label="Close dialog"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  className="size-4"
                >
                  <path
                    d="m5 5 10 10M15 5 5 15"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            {actionError && (
              <p
                role="alert"
                className="mt-5 rounded-lg border border-danger/20 bg-danger-surface px-3 py-2.5 text-sm text-danger"
              >
                {actionError}
              </p>
            )}

            {dialog === "task" ? (
              <form onSubmit={createTask} className="space-y-5 pt-5">
                <TaskFormFields
                  values={taskForm}
                  onChange={changeTaskForm}
                  idPrefix="quick-task"
                  disabled={saving}
                  autoFocusTitle
                />
                <div className="flex justify-end gap-3 border-t border-border pt-5">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    disabled={saving}
                    className="rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-azure px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-60"
                  >
                    {saving ? "Adding task…" : "Add task"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={createEvent} className="space-y-5 pt-5">
                <label
                  htmlFor="quick-event-title"
                  className="block text-sm font-medium"
                >
                  Event title
                  <input
                    id="quick-event-title"
                    value={eventTitle}
                    onChange={(event) => setEventTitle(event.target.value)}
                    className={fieldClassName}
                    maxLength={200}
                    required
                    autoFocus
                  />
                </label>
                <label
                  htmlFor="quick-event-description"
                  className="block text-sm font-medium"
                >
                  Description{" "}
                  <span className="font-normal text-muted">(optional)</span>
                  <textarea
                    id="quick-event-description"
                    value={eventDescription}
                    onChange={(event) =>
                      setEventDescription(event.target.value)
                    }
                    className={`${fieldClassName} min-h-20 resize-y`}
                    maxLength={2000}
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium">
                    Starts
                    <input
                      type="datetime-local"
                      value={eventStartAt}
                      onChange={(event) => setEventStartAt(event.target.value)}
                      className={fieldClassName}
                      required
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Ends
                    <input
                      type="datetime-local"
                      value={eventEndAt}
                      onChange={(event) => setEventEndAt(event.target.value)}
                      className={fieldClassName}
                      required
                    />
                  </label>
                </div>
                <p className="text-xs text-muted">
                  Times use your profile timezone ({user.timeZone}).
                </p>
                <div className="flex justify-end gap-3 border-t border-border pt-5">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    disabled={saving}
                    className="rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-azure px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-60"
                  >
                    {saving ? "Scheduling event…" : "Schedule event"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}) {
  return (
    <div className="min-w-0 px-4 py-4 sm:px-5">
      <p className="truncate text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
        {value}
      </p>
      {detail && (
        <p className="mt-1 truncate text-[11px] text-muted">{detail}</p>
      )}
    </div>
  );
}

function SectionHeading({
  id,
  title,
  detail,
}: {
  id: string;
  title: string;
  detail: string;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h3 id={id} className="text-base font-semibold tracking-tight">
        {title}
      </h3>
      <span className="text-xs text-muted">{detail}</span>
    </div>
  );
}

function EmptySection({ message }: { message: string }) {
  return (
    <p className="border-t border-border py-5 text-sm text-secondary">
      {message}
    </p>
  );
}
