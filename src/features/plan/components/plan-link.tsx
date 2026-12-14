"use client";

import { ListChecksIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { planPath } from "@/features/plan/domain/plan-paths";

/** Plan in the sidebar, the Course's home. */
export function PlanLink({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const path = planPath(courseId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarLink href={path} isActive={pathname === path}>
          <ListChecksIcon />
          <span>Plan</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
