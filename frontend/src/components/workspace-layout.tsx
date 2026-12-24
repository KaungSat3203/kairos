"use client";

import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AuthUser, getAccessToken, getStoredUser } from "@/lib/auth";
import WorkspaceSidebar, {
  type DashboardView,
  type WorkspaceSection,
} from "@/components/workspace-sidebar";

type WorkspaceContextValue = {
  user: AuthUser | null;
  setUser: (user: AuthUser | null) => void;
  sidebarCollapsed: boolean;
  dashboardView: DashboardView;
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

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const viewParam = searchParams.get("view");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openTasksCount, setOpenTasksCount] = useState(0);
  const dashboardView: DashboardView =
    viewParam === "planned" || viewParam === "todo"
      ? "planned"
      : viewParam === "calendar"
        ? "calendar"
        : "dashboard";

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
    function handleAuthExpired() {
      router.replace("/login");
    }

    window.addEventListener("kairos:auth-expired", handleAuthExpired);
    return () =>
      window.removeEventListener("kairos:auth-expired", handleAuthExpired);
  }, [router]);

  useEffect(() => {
    if (pathname !== "/dashboard") return;
    const canonicalView =
      viewParam === "calendar" || viewParam === "planned"
        ? viewParam
        : "overview";
    if (viewParam !== canonicalView) {
      router.replace(`/dashboard?view=${canonicalView}`);
    }
  }, [pathname, router, viewParam]);

  const isChatPage = pathname === "/chat" || pathname.startsWith("/chat/");
  const section: WorkspaceSection = isChatPage
    ? "chat"
    : pathname === "/profile"
      ? "profile"
      : "dashboard";

  return (
    <WorkspaceContext.Provider
      value={{
        user,
        setUser,
        sidebarCollapsed,
        dashboardView,
        setOpenTasksCount,
      }}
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
            openTasksCount={openTasksCount}
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
          />
        )}
        <div
          className={`min-w-0 flex-1 transition-[margin] duration-150 motion-reduce:transition-none ${
            isChatPage ? "flex min-h-0 flex-col" : ""
          } ${user ? (sidebarCollapsed ? "md:ml-16" : "md:ml-64") : ""}`}
        >
          {children}
        </div>
      </div>
    </WorkspaceContext.Provider>
  );
}
