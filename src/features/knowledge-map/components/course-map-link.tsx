"use client";

import { HouseIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { courseMapPath } from "@/features/knowledge-map/domain/map-paths";

/** Home in the sidebar: the Course map, also current on a Topic's page. */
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
          <HouseIcon />
          <span>Home</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
