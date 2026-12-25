import { getLocalDateInTimezone } from "@/lib/time-zone";

export type DashboardTask = {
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
};

export type DashboardEvent = {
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

export type DashboardTodayEvent = DashboardEvent & {
  currentStatus: "upcoming" | "in-progress" | "past";
  isNext: boolean;
};

export type DashboardOverview = {
  date: string;
  timeZone: string;
  openTasksCount: number;
  summary: {
    tasksDueToday: number;
    completedTasksDueToday: number;
    tasksRemainingToday: number;
    eventsToday: number;
    completionRate: number | null;
  };
  todayEvents: DashboardTodayEvent[];
  priorityTasks: DashboardTask[];
  upcomingItems: (DashboardTask | DashboardEvent)[];
  dailyInsight: string;
};

export function dashboardToday(timeZone: string) {
  return getLocalDateInTimezone(new Date(), timeZone);
}

export const dashboardOverviewQueryPrefix = (userId: string) =>
  ["dashboard", "overview", userId] as const;

export const dashboardOverviewQueryKey = (userId: string, date: string) =>
  [...dashboardOverviewQueryPrefix(userId), date] as const;
