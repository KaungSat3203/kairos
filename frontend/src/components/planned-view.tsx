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
import {
  addCalendarDays,
  calendarDaysBetween,
  formatDateInTimezone,
  formatTimeInTimezone,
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
  date: string | null;
  sortAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type PlannedEvent = {
  type: "event";
  id: string;
  title: string;
  description: string | null;
  status: "scheduled";
  startAt: string;
  endAt: string;
  date: string;
  sortAt: string;
  createdAt: string;
  updatedAt: string;
};

type PlannedItem = PlannedTask | PlannedEvent;
type PlannedResponse = { timeZone: string; items: PlannedItem[] };
type PlannedFilter = "all" | "task" | "event";
type PlannedGroup =
  | "Earlier"
  | "Overdue"
  | "Today"
  | "Tomorrow"
  | "This week"
  | "Upcoming"
  | "No due date";

const groups: PlannedGroup[] = [
  "Earlier",
  "Overdue",
  "Today",
  "Tomorrow",
  "This week",
  "Upcoming",
  "No due date",
];
const emptyPlannedItems: PlannedItem[] = [];

function groupFor(item: PlannedItem, today: string): PlannedGroup {
  if (!item.date) return "No due date";
  if (item.date < today) {
    return item.type === "task" && !item.completed ? "Overdue" : "Earlier";
  }
  if (item.date === today) return "Today";
  if (item.date === addCalendarDays(today, 1)) return "Tomorrow";
  return calendarDaysBetween(today, item.date) <= 7 ? "This week" : "Upcoming";
}

export default function PlannedView({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setOpenTasksCount } = useWorkspaceLayout();
  const itemType = searchParams.get("itemType");
  const itemId = searchParams.get("itemId");
  const {
    data: planned,
    error: queryError,
    isFetching,
    isPending,
    refetch,
  } = useQuery({
    queryKey: plannedQueryKey(user.id),
    queryFn: () => apiRequest<PlannedResponse>("/planned"),
  });
  const [filter, setFilter] = useState<PlannedFilter>("all");
  const [actionError, setActionError] = useState("");
  const [detailItem, setDetailItem] = useState<PlannedItem | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const items = planned?.items ?? emptyPlannedItems;
  const timeZone = normalizeTimeZone(planned?.timeZone ?? user.timeZone);
  const loading = isPending;
  const showPlannedSkeleton = useDelayedLoading(loading);
  const urlDetailItem = planned?.items.find(
    (candidate) => candidate.type === itemType && candidate.id === itemId,
  );
  const activeDetailItem = urlDetailItem ?? detailItem;
  const missingUrlItem = Boolean(
    planned && !isFetching && itemId && !urlDetailItem,
  );
  const error =
    actionError ||
    (missingUrlItem
      ? "This planned item is no longer available."
      : queryError instanceof Error
        ? queryError.message
        : queryError
          ? "Could not load your planned items."
          : "");

  useEffect(() => {
    if (planned) {
      setOpenTasksCount(
        planned.items.filter((item) => item.type === "task" && !item.completed)
          .length,
      );
    }
  }, [planned, setOpenTasksCount]);

  useEffect(() => {
    if (missingUrlItem)
      router.replace("/dashboard?view=planned", { scroll: false });
  }, [missingUrlItem, router]);

  function closeDetails() {
    setDetailItem(null);
    setConfirmingCancel(false);
    if (itemId) router.replace("/dashboard?view=planned", { scroll: false });
  }

  const today = getLocalDateInTimezone(new Date(), timeZone);
  const visibleItems = items.filter(
    (item) => filter === "all" || item.type === filter,
  );
  const groupedItems = groups
    .map((group) => ({
      group,
      items: visibleItems.filter((item) => groupFor(item, today) === group),
    }))
    .filter(({ items: groupItems }) => groupItems.length > 0);

  async function toggleTaskCompletion(task: PlannedTask) {
    setSavingAction(true);
    setActionError("");
    try {
      await apiRequest(`/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed: !task.completed }),
      });
      queryClient.setQueryData<PlannedResponse>(
        plannedQueryKey(user.id),
        (current) =>
          current && {
            ...current,
            items: current.items.map((item) =>
              item.type === "task" && item.id === task.id
                ? { ...item, completed: !task.completed }
                : item,
            ),
          },
      );
      await queryClient.invalidateQueries({
        queryKey: plannedQueryKey(user.id),
      });
      await queryClient.invalidateQueries({
        queryKey: dashboardOverviewQueryPrefix(user.id),
      });
      if (detailItem?.type === "task" && detailItem.id === task.id) {
        setDetailItem({ ...task, completed: !task.completed });
      }
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update this task.",
      );
    } finally {
      setSavingAction(false);
    }
  }

  async function cancelEvent(event: PlannedEvent) {
    setSavingAction(true);
    setActionError("");
    try {
      await apiRequest(`/events/${event.id}/cancel`, { method: "PATCH" });
      queryClient.setQueryData<PlannedResponse>(
        plannedQueryKey(user.id),
        (current) =>
          current && {
            ...current,
            items: current.items.filter(
              (item) => item.type !== "event" || item.id !== event.id,
            ),
          },
      );
      closeDetails();
      await queryClient.invalidateQueries({
        queryKey: plannedQueryKey(user.id),
      });
      await queryClient.invalidateQueries({
        queryKey: dashboardOverviewQueryPrefix(user.id),
      });
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Could not cancel this event.",
      );
    } finally {
      setSavingAction(false);
    }
  }

  return (
    <>
      <section aria-label="Planned items" className="max-w-4xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter planned items"
            className="inline-flex rounded-lg border border-border bg-surface p-1"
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
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
                  filter === value
                    ? "bg-brand-azure/10 text-brand-blue dark:text-brand-cyan"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="rounded-lg px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-60"
          >
            {isFetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => {
                setActionError("");
                void refetch();
              }}
              className="mt-2 font-semibold underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        )}

        {loading ? (
          showPlannedSkeleton ? (
            <PlannedSkeleton />
          ) : null
        ) : !planned ? null : groupedItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
            <h2 className="text-base font-semibold">
              Nothing planned here yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-secondary">
              Tasks and scheduled events will appear here as you add them.
            </p>
          </div>
        ) : (
          <div className="space-y-7">
            {groupedItems.map(({ group, items: groupItems }) => (
              <section key={group} aria-labelledby={`planned-${group}`}>
                <h2
                  id={`planned-${group}`}
                  className="mb-3 text-sm font-semibold text-secondary"
                >
                  {group}
                  {(group === "Today" || group === "Tomorrow") && (
                    <span className="ml-2 font-normal text-muted">
                      {formatDateInTimezone(
                        group === "Today" ? today : addCalendarDays(today, 1),
                        timeZone,
                        undefined,
                        user.dateFormat,
                      )}
                    </span>
                  )}
                  {group === "This week" && (
                    <span className="ml-2 font-normal text-muted">
                      Next 7 days
                    </span>
                  )}
                </h2>
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {groupItems.map((item) => (
                    <li
                      key={`${item.type}-${item.id}`}
                      className="flex items-center gap-3 px-4 py-3.5 sm:px-5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDetailItem(item);
                          setConfirmingCancel(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                        aria-label={`View ${item.type}: ${item.title}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${
                            item.type === "task"
                              ? "bg-brand-azure/10 text-brand-blue dark:text-brand-cyan"
                              : "bg-brand-violet/10 text-brand-violet"
                          }`}
                        >
                          {item.type === "task" ? "T" : "E"}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-sm font-medium ${
                              item.type === "task" && item.completed
                                ? "text-muted line-through"
                                : "text-foreground"
                            }`}
                          >
                            {item.title}
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                            <span
                              className={
                                item.type === "task"
                                  ? "text-brand-blue dark:text-brand-cyan"
                                  : "text-brand-violet"
                              }
                            >
                              {item.type === "task" ? "Task" : "Event"}
                            </span>
                            {item.type === "task" && item.dueDate && (
                              <span>
                                Due{" "}
                                {formatDateInTimezone(
                                  item.dueDate,
                                  timeZone,
                                  undefined,
                                  user.dateFormat,
                                )}
                              </span>
                            )}
                            {item.type === "event" && (
                              <span>
                                {formatTimeInTimezone(
                                  item.startAt,
                                  timeZone,
                                  user.timeFormat,
                                )}{" "}
                                –{" "}
                                {formatTimeInTimezone(
                                  item.endAt,
                                  timeZone,
                                  user.timeFormat,
                                )}
                              </span>
                            )}
                            {item.type === "task" && (
                              <span className="capitalize">
                                {item.priority} priority
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                      {item.type === "task" && (
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void toggleTaskCompletion(item)}
                          aria-label={
                            item.completed
                              ? `Reopen ${item.title}`
                              : `Complete ${item.title}`
                          }
                          className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
                        >
                          {item.completed ? "Reopen" : "Complete"}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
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
            className="w-full max-w-lg rounded-xl border border-border bg-surface p-5 shadow-lg sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p
                  className={`text-xs font-semibold ${
                    activeDetailItem.type === "task"
                      ? "text-brand-blue dark:text-brand-cyan"
                      : "text-brand-violet"
                  }`}
                >
                  {activeDetailItem.type === "task"
                    ? "Task"
                    : "Scheduled event"}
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
                className="rounded-md px-2 py-1 text-secondary hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
              >
                Close
              </button>
            </div>

            {activeDetailItem.description && (
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-secondary">
                {activeDetailItem.description}
              </p>
            )}
            <dl className="mt-5 space-y-3 border-t border-border pt-4 text-sm">
              {activeDetailItem.type === "task" ? (
                <>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Status</dt>
                    <dd>{activeDetailItem.completed ? "Completed" : "Open"}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Priority</dt>
                    <dd className="capitalize">{activeDetailItem.priority}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Due date</dt>
                    <dd>{activeDetailItem.dueDate ?? "No due date"}</dd>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Date</dt>
                    <dd>
                      {formatDateInTimezone(
                        activeDetailItem.date,
                        timeZone,
                        undefined,
                        user.dateFormat,
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Time</dt>
                    <dd>
                      {formatTimeInTimezone(
                        activeDetailItem.startAt,
                        timeZone,
                        user.timeFormat,
                      )}{" "}
                      –{" "}
                      {formatTimeInTimezone(
                        activeDetailItem.endAt,
                        timeZone,
                        user.timeFormat,
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">Status</dt>
                    <dd>Scheduled</dd>
                  </div>
                </>
              )}
            </dl>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              {activeDetailItem.type === "task" ? (
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={() => void toggleTaskCompletion(activeDetailItem)}
                  className="rounded-lg bg-brand-azure px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
                >
                  {activeDetailItem.completed ? "Reopen task" : "Complete task"}
                </button>
              ) : confirmingCancel ? (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmingCancel(false)}
                    className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-secondary hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                  >
                    Keep event
                  </button>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => void cancelEvent(activeDetailItem)}
                    className="rounded-lg bg-danger px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-50"
                  >
                    {savingAction ? "Cancelling…" : "Confirm cancellation"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(true)}
                  className="rounded-lg border border-danger/30 px-4 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                >
                  Cancel event
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
