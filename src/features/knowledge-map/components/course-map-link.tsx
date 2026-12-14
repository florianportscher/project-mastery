"use client";

import { WaypointsIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { courseMapPath } from "@/features/knowledge-map/domain/map-paths";

/** The Course map in the sidebar, also current on a Topic's page. */
export function CourseMapLink({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const path = courseMapPath(courseId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarLink
          href={path}
          isActive={pathname === path || pathname.startsWith(`${path}/`)}
        >
          <WaypointsIcon />
          <span>Course map</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
