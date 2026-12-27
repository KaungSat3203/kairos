"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { apiRequest } from "@/lib/api";
import type { AuthUser } from "@/lib/auth";
import {
  PlannedSkeleton,
  useDelayedLoading,
} from "@/components/loading-skeletons";
import { useWorkspaceLayout } from "@/components/workspace-layout";
import { dashboardOverviewQueryPrefix } from "@/lib/dashboard-query";
import { plannedQueryKey } from "@/lib/planned-query";
import TaskEditorDialog from "@/components/task-editor-dialog";
import TaskActionButton from "@/components/task-action-button";
import type { TaskFormValues } from "@/components/task-form-fields";
import {
  calendarDaysBetween,
  formatDateInTimezone,
  formatTimeInTimezone,
  formatTimeOfDay,
  getLocalDateInTimezone,
  normalizeTimeZone,
} from "@/lib/time-zone";

type PlannedTask = {
  type: "task";
  id: string;
  title: string;
  description: string | null;
  completed: boolean;
  priority: "low" | "medium" | "high";
  dueDate: string | null;
  dueTime: string | null;
  isOverdue: boolean;
  date: string | null;
  sortAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  archived?: boolean;
};

type PlannedEvent = {
  type: "event";
  id: string;
  title: string;
  description: string | null;
  status: "scheduled" | "cancelled" | "completed" | "missed";
  startAt: string;
  endAt: string;
  date: string;
  sortAt: string;
  createdAt: string;
  updatedAt: string;
};

type PlannedItem = PlannedTask | PlannedEvent;
type PlannedActivity = {
  completedTasks: PlannedTask[];
  recentCompletedTasks: PlannedTask[];
  olderCompletedTasks: PlannedTask[];
  pastEvents: PlannedEvent[];
  historyPage: number;
  pageSize: number;
  hasMoreCompletedTasks: boolean;
  hasMorePastEvents: boolean;
};
type PlannedResponse = {
  timeZone: string;
  today: string;
  items: PlannedItem[];
  activity: PlannedActivity;
};
type PlannedFilter = "all" | "task" | "event";
type ActiveGroup = "Overdue" | "Today" | "Upcoming" | "No due date";

const emptyItems: PlannedItem[] = [];

function localDateTimeValue(value: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(new Date(value))
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value;
      return result;
    }, {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function groupItems(items: PlannedItem[], today: string, now: number) {
  const groups: { title: ActiveGroup; items: PlannedItem[] }[] = [
    {
      title: "Overdue",
      items: items.filter(
        (item) =>
          isTask(item) && item.isOverdue,
      ),
    },
    {
      title: "Today",
      items: items.filter(
        (item) =>
          (isTask(item) && item.date === today && !item.isOverdue) ||
          (isEvent(item) &&
            item.status === "scheduled" &&
            new Date(item.startAt).getTime() <= now &&
            new Date(item.endAt).getTime() > now),
      ),
    },
  ];
  const upcoming = items.filter((item) =>
    Boolean(item.date && item.date > today),
  );
  const byDate = new Map<string, PlannedItem[]>();
  for (const item of upcoming) {
    const date = item.date!;
    byDate.set(date, [...(byDate.get(date) ?? []), item]);
  }
  for (const dateItems of byDate.values()) {
    groups.push({
      title: "Upcoming",
      items: dateItems.sort((left, right) =>
        (left.type === "event"
          ? left.startAt
          : (left.sortAt ?? left.date ?? "")
        ).localeCompare(
          right.type === "event"
            ? right.startAt
            : (right.sortAt ?? right.date ?? ""),
        ),
      ),
    });
  }
  groups.push({
    title: "No due date",
    items: items.filter((item) => item.type === "task" && !item.date),
  });
  return groups.filter(({ items: group }) => group.length > 0);
}

function isTask(item: PlannedItem): item is PlannedTask {
  return item.type === "task";
}

function isEvent(item: PlannedItem): item is PlannedEvent {
  return item.type === "event";
}

export default function PlannedView({
  user,
  onTaskCompleted,
}: {
  user: AuthUser;
  onTaskCompleted: (task: { id: string; title: string }) => void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setOpenTasksCount } = useWorkspaceLayout();
  const itemType = searchParams.get("itemType");
  const itemId = searchParams.get("itemId");
  const [filter, setFilter] = useState<PlannedFilter>("all");
  const [historyPage, setHistoryPage] = useState(0);
  const [actionError, setActionError] = useState("");
  const [detailItem, setDetailItem] = useState<PlannedItem | null>(null);
  const [eventPendingCancel, setEventPendingCancel] =
    useState<PlannedEvent | null>(null);
  const [cancelError, setCancelError] = useState("");
  const [savingAction, setSavingAction] = useState(false);
  const [editingTask, setEditingTask] = useState<PlannedTask | null>(null);
  const [eventStartAt, setEventStartAt] = useState("");
  const [eventEndAt, setEventEndAt] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const planned = useQuery({
    queryKey: plannedQueryKey(user.id),
    queryFn: () => apiRequest<PlannedResponse>("/planned"),
  });
  const history = useQuery({
    queryKey: plannedQueryKey(user.id, historyPage),
    queryFn: () =>
      apiRequest<PlannedResponse>(`/planned?historyPage=${historyPage}`),
    enabled: historyPage > 0,
  });
  const loading = planned.isPending;
  const showSkeleton = useDelayedLoading(loading);
  const data = planned.data;
  const timeZone = normalizeTimeZone(data?.timeZone ?? user.timeZone);
  const today = data?.today ?? getLocalDateInTimezone(new Date(), timeZone);
  const activeItems = data?.items ?? emptyItems;
  const activeDetailItem =
    (detailItem &&
    activeItems.some(
      (item) => item.type === detailItem.type && item.id === detailItem.id,
    )
      ? activeItems.find(
          (item) => item.type === detailItem.type && item.id === detailItem.id,
        )
      : null) ??
    activeItems.find((item) => item.id === itemId && item.type === itemType) ??
    null;
  const activeGroups = groupItems(
    activeItems.filter((item) => filter === "all" || item.type === filter),
    today,
    currentTime,
  );
  const activityPages = [
    data?.activity,
    ...Array.from(
      { length: historyPage },
      (_, index) =>
        queryClient.getQueryData<PlannedResponse>(
          plannedQueryKey(user.id, index + 1),
        )?.activity,
    ),
  ].filter((page): page is PlannedActivity => Boolean(page));
  const recentlyCompleted = data?.activity.recentCompletedTasks ?? [];
  const olderCompleted =
    historyPage === 0
      ? []
      : [
          ...(data?.activity.olderCompletedTasks ?? []),
          ...activityPages.slice(1).flatMap((page) => page.completedTasks),
        ];
  const pastEvents = activityPages.flatMap((page) => page.pastEvents);
  const latestActivityPage = activityPages.at(-1);
  const queryError =
    planned.error instanceof Error
      ? planned.error.message
      : planned.error
        ? "Could not load your plans."
        : "";

  useEffect(() => {
    const updateTime = () => setCurrentTime(Date.now());
    const timeoutId = window.setTimeout(updateTime, 0);
    const intervalId = window.setInterval(updateTime, 60_000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (data) {
      setOpenTasksCount(
        data.items.filter((item) => item.type === "task").length,
      );
    }
  }, [data, setOpenTasksCount]);

  useEffect(() => {
    if (!data || activeDetailItem || !itemId) return;
    router.replace("/dashboard?view=planned", { scroll: false });
  }, [activeDetailItem, data, itemId, router]);

  function openDetails(item: PlannedItem) {
    setDetailItem(item);
    setActionError("");
    setEventStartAt(
      isEvent(item) ? localDateTimeValue(item.startAt, timeZone) : "",
    );
    setEventEndAt(
      isEvent(item) ? localDateTimeValue(item.endAt, timeZone) : "",
    );
  }

  function closeDetails() {
    setDetailItem(null);
    if (itemId) router.replace("/dashboard?view=planned", { scroll: false });
  }

  function requestEventCancellation(event: PlannedEvent) {
    setCancelError("");
    setEventPendingCancel(event);
    closeDetails();
  }

  function updateActiveCache(
    update: (current: PlannedResponse) => PlannedResponse,
  ) {
    queryClient.setQueryData<PlannedResponse>(
      plannedQueryKey(user.id),
      (current) => (current ? update(current) : current),
    );
  }

  async function completeTask(task: PlannedTask) {
    setSavingAction(true);
    setActionError("");
    const optimisticCompletedAt = new Date().toISOString();
    const optimisticCompletedTask = {
      ...task,
      completed: true,
      completedAt: optimisticCompletedAt,
    };
    updateActiveCache((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== task.id),
      activity: {
        ...current.activity,
        completedTasks: [
          optimisticCompletedTask,
          ...current.activity.completedTasks.filter(
            (item) => item.id !== task.id,
          ),
        ],
        recentCompletedTasks: [
          optimisticCompletedTask,
          ...current.activity.recentCompletedTasks.filter(
            (item) => item.id !== task.id,
          ),
        ],
        olderCompletedTasks: current.activity.olderCompletedTasks.filter(
          (item) => item.id !== task.id,
        ),
      },
    }));
    try {
      const completed = await apiRequest<PlannedTask>(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: true }),
      });
      updateActiveCache((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== task.id),
        activity: {
          ...current.activity,
          completedTasks: [
            {
              ...task,
              ...completed,
              type: "task",
              completed: true,
              completedAt: completed.completedAt ?? optimisticCompletedAt,
            },
            ...current.activity.completedTasks.filter(
              (item) => item.id !== task.id,
            ),
          ],
          recentCompletedTasks: current.activity.recentCompletedTasks.map(
            (item) =>
              item.id === task.id
                ? {
                    ...item,
                    ...completed,
                    completedAt: completed.completedAt ?? optimisticCompletedAt,
                  }
                : item,
          ),
          olderCompletedTasks: current.activity.olderCompletedTasks.filter(
            (item) => item.id !== task.id,
          ),
        },
      }));
      onTaskCompleted(task);
      closeDetails();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not complete this task.",
      );
      void planned.refetch();
    } finally {
      setSavingAction(false);
    }
  }

  async function saveTask(task: PlannedTask, values: TaskFormValues) {
    setSavingAction(true);
    setActionError("");
    try {
      const updated = await apiRequest<PlannedTask>(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: values.title,
          description: values.description || null,
          priority: values.priority,
          dueDate: values.dueDate || null,
          dueTime: values.dueTime || null,
        }),
      });
      const item: PlannedTask = {
        ...task,
        ...updated,
        type: "task",
        date: updated.dueDate,
        sortAt: updated.dueDate
          ? `${updated.dueDate}T${updated.dueTime ?? "23:59"}`
          : null,
      };
      updateActiveCache((current) => ({
        ...current,
        items: current.items.map((existing) =>
          existing.type === "task" && existing.id === task.id
            ? item
            : existing,
        ),
        activity: {
          ...current.activity,
          completedTasks: current.activity.completedTasks.map((existing) =>
            existing.id === task.id ? item : existing,
          ),
          recentCompletedTasks: current.activity.recentCompletedTasks.map(
            (existing) => (existing.id === task.id ? item : existing),
          ),
          olderCompletedTasks: current.activity.olderCompletedTasks.map(
            (existing) => (existing.id === task.id ? item : existing),
          ),
        },
      }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    } catch (error) {
      throw error;
    } finally {
      setSavingAction(false);
    }
  }

  async function reopenTask(task: PlannedTask) {
    setSavingAction(true);
    setActionError("");
    try {
      const reopened = await apiRequest<PlannedTask>(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: false }),
      });
      const item: PlannedTask = {
        ...task,
        ...reopened,
        type: "task",
        completed: false,
        completedAt: null,
        date: reopened.dueDate,
        sortAt: reopened.dueDate
          ? `${reopened.dueDate}T${reopened.dueTime ?? "23:59"}`
          : null,
      };
      updateActiveCache((current) => ({
        ...current,
        items: [...current.items.filter((existing) => existing.id !== task.id), item],
        activity: {
          ...current.activity,
          completedTasks: current.activity.completedTasks.filter(
            (existing) => existing.id !== task.id,
          ),
          recentCompletedTasks: current.activity.recentCompletedTasks.filter(
            (existing) => existing.id !== task.id,
          ),
          olderCompletedTasks: current.activity.olderCompletedTasks.filter(
            (existing) => existing.id !== task.id,
          ),
        },
      }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not reopen this task.",
      );
    } finally {
      setSavingAction(false);
    }
  }

  async function deleteTask(task: PlannedTask) {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`))
      return;
    setSavingAction(true);
    setActionError("");
    try {
      await apiRequest(`/tasks/${task.id}`, { method: "DELETE" });
      updateActiveCache((current) => ({
        ...current,
        items: current.items.filter((existing) => existing.id !== task.id),
        activity: {
          ...current.activity,
          completedTasks: current.activity.completedTasks.filter(
            (existing) => existing.id !== task.id,
          ),
          recentCompletedTasks: current.activity.recentCompletedTasks.filter(
            (existing) => existing.id !== task.id,
          ),
          olderCompletedTasks: current.activity.olderCompletedTasks.filter(
            (existing) => existing.id !== task.id,
          ),
        },
      }));
      closeDetails();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not delete this task.",
      );
    } finally {
      setSavingAction(false);
    }
  }

  async function saveEventSchedule(event: PlannedEvent) {
    if (!eventStartAt || !eventEndAt) {
      setActionError("Choose both a start and end time.");
      return;
    }
    if (eventEndAt <= eventStartAt) {
      setActionError("The end time must be after the start time.");
      return;
    }

    setSavingAction(true);
    setActionError("");
    const previous = event;
    const startDate = eventStartAt.slice(0, 10);
    updateActiveCache((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === event.id && isEvent(item)
          ? {
              ...item,
              date: startDate,
              sortAt: eventStartAt,
            }
          : item,
      ),
    }));
    try {
      const result = await apiRequest<{
        event: { startAt: string; endAt: string };
      }>(`/events/${event.id}`, {
        method: "PATCH",
        body: JSON.stringify({ startAt: eventStartAt, endAt: eventEndAt }),
      });
      updateActiveCache((current) => ({
        ...current,
        items: current.items.map((item) =>
          item.id === event.id && isEvent(item)
            ? {
                ...item,
                startAt: result.event.startAt,
                endAt: result.event.endAt,
                date: localDateTimeValue(result.event.startAt, timeZone).slice(
                  0,
                  10,
                ),
                sortAt: result.event.startAt,
              }
            : item,
        ),
      }));
      closeDetails();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    } catch (error) {
      updateActiveCache((current) => ({
        ...current,
        items: current.items.map((item) =>
          item.id === event.id ? previous : item,
        ),
      }));
      const message =
        error instanceof Error
          ? error.message
          : "Could not reschedule this event.";
      setActionError(
        message.toLowerCase().includes("overlap")
          ? `${message} Choose a different time before saving.`
          : message,
      );
    } finally {
      setSavingAction(false);
    }
  }

  async function setEventOutcome(
    event: PlannedEvent,
    status: "completed" | "missed" | "cancelled",
  ) {
    setSavingAction(true);
    setActionError("");
    try {
      if (status === "cancelled") {
        await apiRequest(`/events/${event.id}/cancel`, { method: "PATCH" });
      } else {
        await apiRequest(`/events/${event.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
      }
      updateActiveCache((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== event.id),
        activity: {
          ...current.activity,
          pastEvents: [
            { ...event, status },
            ...current.activity.pastEvents.filter(
              (item) => item.id !== event.id,
            ),
          ],
        },
      }));
      closeDetails();
      if (status === "cancelled") {
        setEventPendingCancel(null);
        setCancelError("");
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: plannedQueryKey(user.id) }),
        queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        }),
      ]);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not update this event.";
      if (status === "cancelled") {
        setCancelError(message);
      } else {
        setActionError(message);
      }
      void planned.refetch();
    } finally {
      setSavingAction(false);
    }
  }

  async function loadOlderActivity() {
    if (history.isFetching) return;
    setHistoryPage((page) => page + 1);
  }

  function renderActiveItem(item: PlannedItem) {
    const inProgress =
      isEvent(item) &&
      item.status === "scheduled" &&
      currentTime >= new Date(item.startAt).getTime() &&
      currentTime < new Date(item.endAt).getTime();
      const overdueDays =
        isTask(item) && item.date && item.isOverdue
        ? calendarDaysBetween(item.date, today)
        : 0;
    return (
      <li
        key={`${item.type}-${item.id}`}
        className="relative flex items-center gap-3 border-b border-border px-4 py-3 last:border-0 sm:px-5"
      >
        <button
          type="button"
          onClick={() => openDetails(item)}
          aria-label={`View ${item.type}: ${item.title}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
        >
          <span
            aria-hidden="true"
            className={`flex size-8 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold ${
              isTask(item)
                ? "bg-brand-azure/10 text-brand-blue dark:text-brand-cyan"
                : "bg-brand-violet/10 text-brand-violet"
            }`}
          >
            {isTask(item) ? "T" : "E"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {item.title}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>{isTask(item) ? "Task" : "Event"}</span>
              {isTask(item) && item.date && (
                <span>
                  Due{" "}
                  {formatDateInTimezone(
                    item.date,
                    timeZone,
                    undefined,
                    user.dateFormat,
                  )}
                  {item.dueTime &&
                    ` at ${formatTimeOfDay(item.dueTime, user.timeFormat)}`}
                </span>
              )}
              {isEvent(item) && (
                <span>
                  {formatTimeInTimezone(
                    item.startAt,
                    timeZone,
                    user.timeFormat,
                  )}{" "}
                  –{" "}
                  {formatTimeInTimezone(item.endAt, timeZone, user.timeFormat)}
                </span>
              )}
              {isTask(item) && (
                <span className="capitalize">{item.priority} priority</span>
              )}
              {isTask(item) && item.isOverdue && (
                <span className="font-medium text-danger">
                  {overdueDays === 0
                    ? "Overdue"
                    : `${overdueDays} ${
                        overdueDays === 1 ? "day" : "days"
                      } overdue`}
                </span>
              )}
            </span>
          </span>
        </button>
        {inProgress && (
          <span className="shrink-0 rounded-full bg-success/10 px-2 py-1 text-[11px] font-medium text-success">
            In progress
          </span>
        )}
        {isTask(item) && (
          <div
            role="group"
            aria-label={`Actions for ${item.title}`}
            className="flex shrink-0 items-center gap-0.5"
          >
            <TaskActionButton
              action="complete"
              label={`Complete ${item.title}`}
              disabled={savingAction}
              onClick={() => void completeTask(item)}
            />
            <TaskActionButton
              action="edit"
              label={`Edit ${item.title}`}
              disabled={savingAction}
              onClick={() => setEditingTask(item)}
            />
            <TaskActionButton
              action="delete"
              label={`Delete ${item.title}`}
              disabled={savingAction}
              onClick={() => void deleteTask(item)}
            />
          </div>
        )}
        {isEvent(item) &&
          item.status === "scheduled" &&
          currentTime > 0 &&
          new Date(item.startAt).getTime() > currentTime && (
            <details className="relative shrink-0">
              <summary
                aria-label={`Actions for ${item.title}`}
                className="flex size-8 cursor-pointer list-none items-center justify-center rounded-md text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure [&::-webkit-details-marker]:hidden"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="size-4"
                >
                  <circle cx="4" cy="10" r="1.5" />
                  <circle cx="10" cy="10" r="1.5" />
                  <circle cx="16" cy="10" r="1.5" />
                </svg>
              </summary>
              <div className="absolute right-0 top-full z-20 mt-1 min-w-36 rounded-lg border border-border bg-surface p-1 shadow-lg">
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={(clickEvent) => {
                    clickEvent.currentTarget
                      .closest("details")
                      ?.removeAttribute("open");
                    openDetails(item);
                  }}
                  className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-background focus-visible:outline-2 focus-visible:outline-brand-azure disabled:opacity-50"
                >
                  Reschedule
                </button>
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={(clickEvent) => {
                    clickEvent.currentTarget
                      .closest("details")
                      ?.removeAttribute("open");
                    requestEventCancellation(item);
                  }}
                  className="block w-full rounded-md px-3 py-2 text-left text-sm text-danger hover:bg-danger-surface focus-visible:outline-2 focus-visible:outline-danger disabled:opacity-50"
                >
                  Cancel event
                </button>
              </div>
            </details>
          )}
      </li>
    );
  }

  if (loading) {
    return showSkeleton ? <PlannedSkeleton /> : null;
  }

  const displayError =
    actionError ||
    queryError ||
    (planned.data ? "" : "Could not load your plans.");
  const historyError =
    history.error instanceof Error ? history.error.message : "";

  return (
    <>
      <section
        aria-label="Planned workspace"
        className="max-w-7xl lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
      >
        <div className="mb-5 flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter active plans"
            className="inline-flex border-b border-border"
          >
            {(
              [
                ["all", "All"],
                ["task", "Tasks"],
                ["event", "Events"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
                  filter === value
                    ? "border-brand-azure text-foreground"
                    : "border-transparent text-secondary hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void planned.refetch()}
            disabled={planned.isFetching}
            className="px-2 py-2 text-sm text-secondary hover:text-foreground disabled:opacity-60"
          >
            {planned.isFetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
          >
            <p>{displayError}</p>
            <button
              type="button"
              onClick={() => {
                setActionError("");
                void planned.refetch();
              }}
              className="shrink-0 font-semibold underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        )}

        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(19rem,0.8fr)] lg:gap-12">
          <section
            aria-labelledby="active-plans-heading"
            className="min-w-0"
          >
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 id="active-plans-heading" className="text-lg font-semibold">
                Active Plans
              </h2>
              <span className="text-xs text-muted">
                {activeItems.length}{" "}
                {activeItems.length === 1 ? "item" : "items"}
              </span>
            </div>
            {activeGroups.length === 0 ? (
              <div className="border-y border-border py-8 text-sm text-secondary">
                {filter === "event"
                  ? "No active events. Your schedule is clear."
                  : filter === "task"
                    ? "No active tasks. Nothing needs your attention."
                    : "Nothing needs your attention right now."}
              </div>
            ) : (
              <div className="space-y-7">
                {activeGroups.map(({ title, items }) => (
                  <section key={`${title}-${items[0]?.date ?? "undated"}`}>
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-secondary">
                      {title === "Upcoming" && items[0]?.date
                        ? formatDateInTimezone(
                            items[0].date,
                            timeZone,
                            {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                            },
                            user.dateFormat,
                          )
                        : title}
                      {title === "Today" && (
                        <span className="font-normal text-muted">
                          {formatDateInTimezone(
                            today,
                            timeZone,
                            undefined,
                            user.dateFormat,
                          )}
                        </span>
                      )}
                    </h3>
                    <ul className="divide-y divide-border border-y border-border">
                      {[...items]
                        .sort((left, right) => {
                          if (isTask(left) && isTask(right)) {
                            return (left.sortAt ?? "").localeCompare(
                              right.sortAt ?? "",
                            );
                          }
                          if (isEvent(left) && isEvent(right)) {
                            return left.startAt.localeCompare(right.startAt);
                          }
                          return isTask(left) ? -1 : 1;
                        })
                        .map(renderActiveItem)}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </section>

          <aside
            aria-labelledby="recent-activity-heading"
            className="min-w-0 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"
          >
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2
                id="recent-activity-heading"
                className="text-lg font-semibold"
              >
                Recent Activity
              </h2>
            </div>

            <div className="space-y-8">
            <section aria-labelledby="recent-completed-heading">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3
                  id="recent-completed-heading"
                  className="text-sm font-semibold text-secondary"
                >
                  Recently completed
                </h3>
                <span className="text-xs text-muted">Last 7 days</span>
              </div>
              {recentlyCompleted.length === 0 ? (
                <p className="border-y border-border py-4 text-sm text-secondary">
                  Completed tasks from the last 7 days will appear here.
                </p>
              ) : (
                <ul className="divide-y divide-border border-y border-border">
                  {recentlyCompleted.map((task) => (
                    <li key={task.id} className="flex items-center gap-3 py-3">
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success/10 text-xs text-success">
                        ✓
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {task.title}
                        </span>
                        <span className="mt-1 block text-xs text-muted">
                          {task.completedAt
                            ? `Completed ${formatDateInTimezone(
                                task.completedAt,
                                timeZone,
                                {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                },
                                user.dateFormat,
                              )}`
                            : "Completed"}
                        </span>
                      </span>
                      <div
                        role="group"
                        aria-label={`Actions for completed task ${task.title}`}
                        className="flex shrink-0 items-center gap-0.5"
                      >
                        <TaskActionButton
                          action="reopen"
                          label={`Reopen ${task.title}`}
                          disabled={savingAction}
                          onClick={() => void reopenTask(task)}
                        />
                        <TaskActionButton
                          action="edit"
                          label={`Edit ${task.title}`}
                          disabled={savingAction}
                          onClick={() => setEditingTask(task)}
                        />
                        <TaskActionButton
                          action="delete"
                          label={`Delete ${task.title}`}
                          disabled={savingAction}
                          onClick={() => void deleteTask(task)}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {historyPage > 0 && olderCompleted.length > 0 && (
              <section aria-labelledby="earlier-completed-heading">
                <h3
                  id="earlier-completed-heading"
                  className="mb-2 text-sm font-semibold text-secondary"
                >
                  Earlier completed
                </h3>
                <ul className="divide-y divide-border border-y border-border">
                  {olderCompleted.map((task) => (
                    <li key={task.id} className="flex items-center gap-3 py-3">
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success/10 text-xs text-success">
                        ✓
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {task.title}
                        </span>
                        <span className="mt-1 block text-xs text-muted">
                          {task.completedAt
                            ? `Completed ${formatDateInTimezone(
                                task.completedAt,
                                timeZone,
                                {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                },
                                user.dateFormat,
                              )}`
                            : "Completed"}
                        </span>
                      </span>
                      <div
                        role="group"
                        aria-label={`Actions for completed task ${task.title}`}
                        className="flex shrink-0 items-center gap-0.5"
                      >
                        <TaskActionButton
                          action="reopen"
                          label={`Reopen ${task.title}`}
                          disabled={savingAction}
                          onClick={() => void reopenTask(task)}
                        />
                        <TaskActionButton
                          action="edit"
                          label={`Edit ${task.title}`}
                          disabled={savingAction}
                          onClick={() => setEditingTask(task)}
                        />
                        <TaskActionButton
                          action="delete"
                          label={`Delete ${task.title}`}
                          disabled={savingAction}
                          onClick={() => void deleteTask(task)}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby="past-events-heading">
              <h3
                id="past-events-heading"
                className="mb-2 text-sm font-semibold text-secondary"
              >
                Past Events
              </h3>
              {pastEvents.length === 0 ? (
                <p className="border-y border-border py-4 text-sm text-secondary">
                  Events that have ended will appear here.
                </p>
              ) : (
                <ul className="divide-y divide-border border-y border-border">
                  {pastEvents.map((event) => (
                    <li key={event.id} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {event.title}
                          </p>
                          <p className="mt-1 text-xs text-muted">
                            {formatDateInTimezone(
                              event.date,
                              timeZone,
                              undefined,
                              user.dateFormat,
                            )}{" "}
                            ·{" "}
                            {formatTimeInTimezone(
                              event.startAt,
                              timeZone,
                              user.timeFormat,
                            )}
                            –
                            {formatTimeInTimezone(
                              event.endAt,
                              timeZone,
                              user.timeFormat,
                            )}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-medium ${
                            event.status === "completed"
                              ? "text-success"
                              : event.status === "missed"
                                ? "text-danger"
                                : event.status === "cancelled"
                                  ? "text-muted"
                                  : "text-secondary"
                          } capitalize`}
                        >
                          {event.status === "scheduled"
                            ? "No outcome"
                            : event.status}
                        </span>
                      </div>
                      {event.status === "scheduled" &&
                        currentTime > 0 &&
                        new Date(event.endAt).getTime() <= currentTime && (
                          <div className="mt-2 flex gap-3 pl-0.5">
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() =>
                                void setEventOutcome(event, "completed")
                              }
                              className="text-xs font-medium text-success hover:underline disabled:opacity-50"
                            >
                              Mark completed
                            </button>
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() =>
                                void setEventOutcome(event, "missed")
                              }
                              className="text-xs font-medium text-danger hover:underline disabled:opacity-50"
                            >
                              Mark missed
                            </button>
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() => requestEventCancellation(event)}
                              className="text-xs text-secondary hover:underline disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                    </li>
                  ))}
                </ul>
              )}
              {(latestActivityPage?.hasMoreCompletedTasks ||
                latestActivityPage?.hasMorePastEvents ||
                (historyPage === 0 &&
                  (data?.activity.olderCompletedTasks.length ?? 0) > 0)) && (
                <button
                  type="button"
                  disabled={history.isFetching}
                  onClick={() => void loadOlderActivity()}
                  className="mt-2 text-xs font-medium text-brand-blue hover:underline dark:text-brand-cyan disabled:opacity-50"
                >
                  {history.isFetching ? "Loading…" : "View older activity"}
                </button>
              )}
              {historyError && (
                <p role="alert" className="mt-2 text-xs text-danger">
                  {historyError}
                </p>
              )}
            </section>
            </div>
          </aside>
        </div>
      </section>

      {activeDetailItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDetails();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="planned-detail-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-lg sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-secondary">
                  {isTask(activeDetailItem) ? "Task" : "Reschedule event"}
                </p>
                <h2
                  id="planned-detail-title"
                  className="mt-1 text-lg font-semibold"
                >
                  {activeDetailItem.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close details"
                className="px-2 py-1 text-sm text-secondary hover:text-foreground"
              >
                Close
              </button>
            </div>
            {activeDetailItem.description && (
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-secondary">
                {activeDetailItem.description}
              </p>
            )}
            {isTask(activeDetailItem) ? (
              <div className="mt-5 border-t border-border pt-4">
                <p className="text-xs font-medium text-muted">Due</p>
                <p className="mt-1 text-sm">
                  {activeDetailItem.dueDate
                    ? `${formatDateInTimezone(
                        activeDetailItem.dueDate,
                        timeZone,
                        undefined,
                        user.dateFormat,
                      )}${
                        activeDetailItem.dueTime
                          ? ` at ${formatTimeOfDay(
                              activeDetailItem.dueTime,
                              user.timeFormat,
                            )}`
                          : ""
                      }`
                    : "No due date"}
                </p>
              </div>
            ) : (
              <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                <label
                  className="block text-sm font-medium"
                  htmlFor="planned-event-start"
                >
                  Starts
                  <input
                    id="planned-event-start"
                    type="datetime-local"
                    required
                    value={eventStartAt}
                    onChange={(event) => setEventStartAt(event.target.value)}
                    className="mt-2 w-full border-b border-border bg-transparent px-0 py-2 text-sm outline-none focus:border-brand-azure"
                  />
                </label>
                <label
                  className="block text-sm font-medium"
                  htmlFor="planned-event-end"
                >
                  Ends
                  <input
                    id="planned-event-end"
                    type="datetime-local"
                    required
                    value={eventEndAt}
                    onChange={(event) => setEventEndAt(event.target.value)}
                    className="mt-2 w-full border-b border-border bg-transparent px-0 py-2 text-sm outline-none focus:border-brand-azure"
                  />
                </label>
              </div>
            )}
            {actionError && (
              <p role="alert" className="mt-4 text-sm text-danger">
                {actionError}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={closeDetails}
                className="px-3 py-2 text-sm text-secondary hover:text-foreground"
              >
                Close
              </button>
              {isTask(activeDetailItem) ? (
                <>
                  <TaskActionButton
                    action="edit"
                    label={`Edit ${activeDetailItem.title}`}
                    disabled={savingAction}
                    onClick={() => setEditingTask(activeDetailItem)}
                  />
                  <TaskActionButton
                    action="delete"
                    label={`Delete ${activeDetailItem.title}`}
                    disabled={savingAction}
                    onClick={() => void deleteTask(activeDetailItem)}
                  />
                  <TaskActionButton
                    action="complete"
                    label={`Complete ${activeDetailItem.title}`}
                    disabled={savingAction}
                    onClick={() => void completeTask(activeDetailItem)}
                  />
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => void saveEventSchedule(activeDetailItem)}
                    className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-background disabled:opacity-50"
                  >
                    {savingAction ? "Saving…" : "Reschedule event"}
                  </button>
                  {activeDetailItem.status === "scheduled" && (
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={() =>
                        isEvent(activeDetailItem) &&
                        requestEventCancellation(activeDetailItem)
                      }
                      className="rounded-lg border border-danger/30 px-3 py-2 text-sm font-medium text-danger hover:bg-danger-surface disabled:opacity-50"
                    >
                      Cancel event
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      )}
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
      {eventPendingCancel && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/30 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingAction) {
              setEventPendingCancel(null);
              setCancelError("");
            }
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cancel-event-title"
            aria-describedby="cancel-event-description"
            className="w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-lg sm:p-6"
          >
            <p className="text-xs font-semibold text-danger">Cancel event</p>
            <h2 id="cancel-event-title" className="mt-1 text-lg font-semibold">
              {eventPendingCancel.title}
            </h2>
            <p
              id="cancel-event-description"
              className="mt-3 text-sm leading-6 text-secondary"
            >
              This event will be removed from Active Plans and kept in Past
              Events.
            </p>
            {cancelError && (
              <p role="alert" className="mt-4 text-sm text-danger">
                {cancelError}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={savingAction}
                onClick={() => {
                  setEventPendingCancel(null);
                  setCancelError("");
                }}
                className="px-3 py-2 text-sm text-secondary hover:text-foreground disabled:opacity-50"
              >
                Keep event
              </button>
              <button
                type="button"
                disabled={savingAction}
                onClick={() =>
                  void setEventOutcome(eventPendingCancel, "cancelled")
                }
                className="rounded-lg bg-danger px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {savingAction ? "Cancelling…" : "Confirm cancellation"}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
