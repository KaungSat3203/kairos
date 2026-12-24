"use client";

import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthUser, getAccessToken, getStoredUser } from "@/lib/auth";
import WorkspaceSidebar, {
  type DashboardView,
  type WorkspaceSection,
} from "@/components/workspace-sidebar";

type WorkspaceContextValue = {
  user: AuthUser | null;
  setUser: (user: AuthUser | null) => void;
  dashboardView: DashboardView;
  setDashboardView: (view: DashboardView) => void;
  setOpenTasksCount: (count: number) => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspaceLayout() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspaceLayout must be used inside WorkspaceLayout");
  }
  return context;
}

export default function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [dashboardView, setDashboardView] =
    useState<DashboardView>("dashboard");
  const [openTasksCount, setOpenTasksCount] = useState(0);

  useEffect(() => {
    const storedUser = getStoredUser();
    if (!getAccessToken() || !storedUser) {
      router.replace("/login");
      return;
    }

    const timeoutId = window.setTimeout(() => setUser(storedUser), 0);
    return () => window.clearTimeout(timeoutId);
  }, [router]);

  useEffect(() => {
    if (pathname !== "/dashboard") return;
    const requestedView = new URLSearchParams(window.location.search).get("view");
    const timeoutId = window.setTimeout(() => {
      if (
        requestedView === "dashboard" ||
        requestedView === "calendar" ||
        requestedView === "todo"
      ) {
        setDashboardView(requestedView);
      } else {
        setDashboardView("dashboard");
      }
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [pathname]);

  const section: WorkspaceSection =
    pathname === "/chat"
      ? "chat"
      : pathname === "/profile"
        ? "profile"
        : "dashboard";
  const isChatPage = pathname === "/chat";

  return (
    <WorkspaceContext.Provider
      value={{ user, setUser, dashboardView, setDashboardView, setOpenTasksCount }}
    >
      <div
        className={`bg-background text-foreground ${
          isChatPage
            ? "flex h-dvh flex-col overflow-hidden md:flex-row"
            : "min-h-screen md:flex"
        }`}
      >
        {user && (
          <WorkspaceSidebar
            user={user}
            section={section}
            dashboardView={dashboardView}
            onDashboardViewChange={setDashboardView}
            openTasksCount={openTasksCount}
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
          />
        )}
        <div
          className={`min-w-0 flex-1 transition-[margin] duration-150 motion-reduce:transition-none ${
            isChatPage ? "flex min-h-0 flex-col" : ""
          } ${
            user ? (sidebarCollapsed ? "md:ml-16" : "md:ml-64") : ""
          }`}
        >
          {children}
        </div>
      </div>
    </WorkspaceContext.Provider>
  );
}
