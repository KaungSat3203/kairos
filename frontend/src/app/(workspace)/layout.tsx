import { Suspense } from "react";
import type { ReactNode } from "react";
import { WorkspaceSkeleton } from "@/components/loading-skeletons";
import WorkspaceLayout from "@/components/workspace-layout";

export default function AuthenticatedWorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceLayout>{children}</WorkspaceLayout>
    </Suspense>
  );
}
