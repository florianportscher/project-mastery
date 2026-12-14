"use client";

import { TimerIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { mockExamPath } from "@/features/tasks/domain/exam-paths";

/** Mock exam in the sidebar; also current on a run's page. */
export function MockExamLink({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const path = mockExamPath(courseId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarLink
          href={path}
          isActive={pathname === path || pathname.startsWith(`${path}/`)}
        >
          <TimerIcon />
          <span>Mock exam</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
