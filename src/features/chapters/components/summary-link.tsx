"use client";

import { BookOpenIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { summaryPath } from "@/features/chapters/domain/chapter-paths";

/** Summary in the sidebar. */
export function SummaryLink({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const path = summaryPath(courseId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarLink href={path} isActive={pathname === path}>
          <BookOpenIcon />
          <span>Summary</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
