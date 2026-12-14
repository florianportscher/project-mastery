"use client";

import { WorkflowIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { graphPath } from "@/features/chapters/domain/chapter-paths";

/** Graph in the sidebar. */
export function GraphLink({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const path = graphPath(courseId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarLink href={path} isActive={pathname === path}>
          <WorkflowIcon />
          <span>Graph</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
