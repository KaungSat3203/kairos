"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthUser } from "@/lib/auth";

export type WorkspaceSection =
  | "dashboard"
  | "calendar"
  | "todo"
  | "chat"
  | "profile";
export type DashboardView = "dashboard" | "calendar" | "todo";

type WorkspaceSidebarProps = {
  user: AuthUser;
  section: WorkspaceSection;
  openTasksCount: number;
  collapsed: boolean;
  onToggle: () => void;
  dashboardView?: DashboardView;
  onDashboardViewChange?: (view: DashboardView) => void;
};

const navigation: {
  id: DashboardView;
  label: string;
  icon: "dashboard" | "calendar" | "todo";
}[] = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "todo", label: "To do", icon: "todo" },
];

function NavIcon({
  name,
  className = "size-[18px]",
}: {
  name:
    | "dashboard"
    | "calendar"
    | "todo"
    | "assistant"
    | "sidebar"
    | "sun"
    | "moon";
  className?: string;
}) {
  const paths = {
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
    assistant: (
      <path d="M12 3v3m0 12v3m9-9h-3m-12 0H3m15.36-6.36-2.12 2.12m-8.48 8.48-2.12 2.12m12.72 0-2.12-2.12m-8.48-8.48L5.64 5.64" />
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

export default function WorkspaceSidebar({
  user,
  section,
  openTasksCount,
  collapsed,
  onToggle,
  dashboardView = "dashboard",
  onDashboardViewChange,
}: WorkspaceSidebarProps) {
  const [themeMode, setThemeMode] = useState<"light" | "dark">("light");

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("kairos_theme");
    const initialTheme =
      savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    const timeoutId = window.setTimeout(() => {
      document.documentElement.dataset.theme = initialTheme;
      setThemeMode(initialTheme);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  function toggleTheme() {
    const nextTheme = themeMode === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem("kairos_theme", nextTheme);
    setThemeMode(nextTheme);
  }

  function navClass(active: boolean) {
    return `inline-flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
      active
        ? "bg-brand-azure/10 text-brand-blue dark:text-brand-cyan"
        : "text-secondary hover:bg-background hover:text-foreground"
    } ${collapsed ? "md:w-11 md:justify-center md:px-0" : ""}`;
  }

  return (
    <aside
      className={`flex w-full shrink-0 flex-col border-b border-border bg-surface px-3 py-3 transition-[width,padding] duration-150 motion-reduce:transition-none md:fixed md:inset-y-0 md:z-20 md:border-b-0 md:border-r md:py-4 ${
        collapsed ? "md:w-16 md:px-2" : "md:w-64 md:px-4"
      }`}
    >
      <div
        className={`mb-4 flex items-center ${
          collapsed ? "justify-center" : "justify-between"
        }`}
      >
        <Link
          href="/dashboard"
          className={`flex w-fit items-center gap-2 rounded-md text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure ${
            collapsed ? "md:hidden" : ""
          }`}
          aria-label="Kairos dashboard"
        >
          <Image
            src="/Kairos.svg"
            alt=""
            width={935}
            height={995}
            priority
            className="size-7 shrink-0 object-contain"
          />
          <span>Kairos</span>
        </Link>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-md p-2 text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
        >
          <NavIcon name="sidebar" />
        </button>
      </div>

      <nav
        aria-label="Workspace navigation"
        className={`flex gap-1 overflow-x-auto md:flex-col ${
          collapsed ? "md:items-center" : ""
        }`}
      >
        {navigation.map((item) => {
          const active =
            section === "dashboard" && dashboardView === item.id;
          return (
            section === "dashboard" && onDashboardViewChange ? (
              <button
                key={item.id}
                type="button"
                onClick={() => onDashboardViewChange(item.id)}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
                className={navClass(active)}
              >
                <NavIcon name={item.icon} />
                <span className={collapsed ? "md:hidden" : ""}>
                  {item.label}
                </span>
                {item.id === "todo" && openTasksCount > 0 && !collapsed && (
                  <span
                    className="ml-auto rounded-md px-1.5 py-0.5 text-xs tabular-nums"
                  >
                    {openTasksCount}
                  </span>
                )}
              </button>
            ) : (
              <Link
                key={item.id}
                href={`/dashboard${item.id === "dashboard" ? "" : `?view=${item.id}`}`}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
                className={navClass(active)}
              >
                <NavIcon name={item.icon} />
                <span className={collapsed ? "md:hidden" : ""}>
                  {item.label}
                </span>
                {item.id === "todo" && openTasksCount > 0 && !collapsed && (
                  <span
                    className="ml-auto rounded-md px-1.5 py-0.5 text-xs tabular-nums"
                  >
                    {openTasksCount}
                  </span>
                )}
              </Link>
            )
          );
        })}

        <Link
          href="/chat"
          aria-current={section === "chat" ? "page" : undefined}
          aria-label={collapsed ? "AI assistant" : undefined}
          title={collapsed ? "AI assistant" : undefined}
          className={navClass(section === "chat")}
        >
          <NavIcon name="assistant" />
          <span className={collapsed ? "md:hidden" : ""}>AI assistant</span>
        </Link>
      </nav>

      <div className="mt-3 border-t border-border pt-3 md:mt-auto md:pt-4">
        <Link
          href="/profile"
          aria-current={section === "profile" ? "page" : undefined}
          aria-label={`Profile: ${user.name}`}
          title={collapsed ? user.name : undefined}
          className={`flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
            collapsed ? "md:justify-center md:px-0" : ""
          }`}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-azure/10 text-sm font-semibold text-brand-blue dark:text-brand-cyan">
            {user.name.trim().charAt(0).toUpperCase()}
          </span>
          <span className={collapsed ? "md:hidden" : ""}>
            <span className="block truncate text-sm font-medium">
              {user.name}
            </span>
          </span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${themeMode === "light" ? "dark" : "light"} mode`}
          title={collapsed ? `${themeMode} mode` : undefined}
          className={`mt-1 inline-flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure ${
            collapsed ? "md:justify-center md:px-0" : ""
          }`}
        >
          <NavIcon name={themeMode === "light" ? "moon" : "sun"} />
          <span className={collapsed ? "md:hidden" : ""}>
            {themeMode === "light" ? "Dark mode" : "Light mode"}
          </span>
        </button>
      </div>
    </aside>
  );
}
