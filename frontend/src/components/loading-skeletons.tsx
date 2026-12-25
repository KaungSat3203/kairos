"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

export function useDelayedLoading(loading: boolean, delayMs = 160) {
  const [visible, setVisible] = useState(false);
  const [previousLoading, setPreviousLoading] = useState(loading);

  if (loading !== previousLoading) {
    setPreviousLoading(loading);
    setVisible(false);
  }

  useEffect(() => {
    if (!loading) return;

    const timeoutId = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timeoutId);
  }, [delayMs, loading]);

  return visible;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer block rounded-md bg-border/60 ${className}`}
    />
  );
}

function LoadingRegion({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className={className}
    >
      {children}
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <LoadingRegion
      label="Loading workspace"
      className="min-h-screen bg-background text-foreground md:flex"
    >
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-border bg-surface px-4 py-6 md:block">
        <Skeleton className="mb-10 h-8 w-32" />
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </aside>
      <main className="min-w-0 flex-1 md:ml-64">
        <div className="mx-auto max-w-6xl px-4 pb-12 pt-7 sm:px-8 sm:pt-9">
          <DashboardOverviewSkeleton />
        </div>
      </main>
    </LoadingRegion>
  );
}

export function DashboardOverviewSkeleton() {
  return (
    <LoadingRegion label="Loading daily overview">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-8 w-64 max-w-[75vw]" />
          <Skeleton className="h-4 w-56 max-w-[65vw]" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-24 rounded-lg" />
          <Skeleton className="h-10 w-28 rounded-lg" />
        </div>
      </header>

      <div className="mb-6 grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="min-h-24 space-y-3 px-4 py-4 sm:px-5">
            <Skeleton className="h-3 w-24 max-w-full" />
            <Skeleton className="h-7 w-12" />
            <Skeleton className="h-3 w-28 max-w-full" />
          </div>
        ))}
      </div>

      <div className="mb-7 border-l-2 border-border py-1 pl-4">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
        <Skeleton className="mt-2 h-4 w-4/5 max-w-xl" />
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <OverviewListSkeleton />
        <div className="space-y-8">
          <OverviewListSkeleton />
          <OverviewListSkeleton />
        </div>
      </div>
    </LoadingRegion>
  );
}

function OverviewListSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-20" />
      </div>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="flex items-start gap-3 py-1">
          <Skeleton className="mt-0.5 size-5 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function TaskRowsSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="rounded-xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-4 w-48 max-w-[65vw]" />
                <Skeleton className="h-5 w-24 rounded-md" />
              </div>
              <Skeleton className="h-3 w-full max-w-md" />
              <Skeleton className="h-3 w-28" />
            </div>
            <div className="flex gap-2 border-t border-border pt-3 sm:border-0 sm:pt-0">
              <Skeleton className="h-8 w-20 rounded-lg" />
              <Skeleton className="h-8 w-16 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function TaskListSkeleton() {
  return (
    <LoadingRegion label="Loading tasks">
      <TaskRowsSkeleton />
    </LoadingRegion>
  );
}

export function CalendarSkeleton() {
  return (
    <LoadingRegion
      label="Loading calendar"
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <Skeleton className="h-5 w-36" />
        <div className="flex items-center gap-2">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-8 w-14 rounded-md" />
          <Skeleton className="size-8 rounded-md" />
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-border">
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className="flex justify-center px-1 py-3">
            <Skeleton className="h-3 w-8 max-w-full" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: 42 }, (_, index) => (
          <div
            key={index}
            className="min-h-16 border-b border-r border-border p-1.5 sm:min-h-24 sm:p-2"
          >
            <Skeleton className="size-7 rounded-full" />
            {index % 4 === 1 && (
              <Skeleton className="mt-2 h-3 w-3/4 max-w-16" />
            )}
          </div>
        ))}
      </div>
      <div className="space-y-3 border-t border-border px-4 py-5 sm:px-5">
        <Skeleton className="h-4 w-40" />
        <TaskRowsSkeleton />
      </div>
    </LoadingRegion>
  );
}

export function PlannedSkeleton() {
  return (
    <LoadingRegion
      label="Loading planned workspace"
      className="max-w-7xl"
    >
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(19rem,0.8fr)] lg:gap-12">
        <div className="space-y-7">
          <Skeleton className="mb-4 h-6 w-36" />
          {Array.from({ length: 3 }, (_, groupIndex) => (
            <section key={groupIndex}>
              <Skeleton className="mb-3 h-4 w-28" />
              <div className="divide-y divide-border border-y border-border">
                {Array.from({ length: 3 }, (_, itemIndex) => (
                  <div
                    key={itemIndex}
                    className="flex items-center gap-3 px-4 py-3 sm:px-5"
                  >
                    <Skeleton className="size-8 shrink-0 rounded-md" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-2/5" />
                    </div>
                    <Skeleton className="h-7 w-16 rounded-lg" />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="space-y-8 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <section>
            <Skeleton className="mb-4 h-6 w-40" />
            <Skeleton className="mb-3 h-4 w-44" />
            <div className="space-y-4 border-y border-border py-3">
              {Array.from({ length: 3 }, (_, index) => (
                <div key={index} className="flex gap-3">
                  <Skeleton className="size-5 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-2/5" />
                  </div>
                </div>
              ))}
            </div>
          </section>
            <section>
              <Skeleton className="mb-3 h-4 w-28" />
              <div className="space-y-4 border-y border-border py-3">
                {Array.from({ length: 2 }, (_, index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-2/5" />
                  </div>
                ))}
              </div>
            </section>
        </div>
      </div>
    </LoadingRegion>
  );
}

export function ProfileSkeleton() {
  return (
    <LoadingRegion
      label="Loading settings"
      className="min-h-screen bg-background text-foreground"
    >
      <div className="w-full px-7 py-12 sm:px-12 sm:py-16 xl:px-16">
        <Skeleton className="h-9 w-36" />
        <div className="mt-12 grid gap-12 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-20">
          <div className="hidden space-y-5 lg:block">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-4 w-40" />
            ))}
          </div>
          <Skeleton className="h-10 w-full rounded-lg lg:hidden" />
          <div>
            <Skeleton className="mb-8 h-6 w-48" />
            <div className="max-w-2xl border-t border-border pt-8">
              <div className="space-y-8">
                {Array.from({ length: 2 }, (_, index) => (
                  <div key={index}>
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="mt-4 h-10 w-full" />
                  </div>
                ))}
              </div>
              <div className="mt-10 flex gap-8">
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-9 w-16" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}

export function ConversationListSkeleton() {
  return (
    <LoadingRegion label="Loading conversations" className="mt-4 space-y-1">
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full rounded-md" />
      ))}
    </LoadingRegion>
  );
}

export function ChatMessagesSkeleton() {
  return (
    <LoadingRegion
      label="Loading conversation messages"
      className="flex flex-col gap-8"
    >
      <div className="space-y-3">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-4 w-full max-w-2xl" />
        <Skeleton className="h-4 w-4/5 max-w-xl" />
      </div>
      <div className="ml-auto w-full max-w-[80%] space-y-2 rounded-2xl bg-surface-elevated px-4 py-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/5" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-4 w-full max-w-2xl" />
        <Skeleton className="h-4 w-11/12 max-w-2xl" />
        <Skeleton className="h-4 w-2/3 max-w-lg" />
      </div>
    </LoadingRegion>
  );
}
