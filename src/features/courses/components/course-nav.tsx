"use client";

import { FilesIcon, GraduationCapIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  coursePath,
  materialsPath,
  topicsPath,
} from "@/features/courses/domain/course-paths";

/** The sidebar's links to the parts of the open Course. */
export function CourseNav({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const materials = materialsPath(courseId);
  const links = [
    {
      href: coursePath(courseId),
      label: "Study",
      icon: <GraduationCapIcon />,
      active:
        pathname === coursePath(courseId) ||
        pathname.startsWith(topicsPath(courseId)),
    },
    {
      href: materials,
      label: "Materials",
      icon: <FilesIcon />,
      active: pathname.startsWith(materials),
    },
  ];
  return (
    <nav aria-label="Course">
      <SidebarMenu>
        {links.map(({ href, label, icon, active }) => (
          <SidebarMenuItem key={href}>
            <SidebarMenuButton asChild isActive={active}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={() => isMobile && setOpenMobile(false)}
              >
                {icon}
                <span>{label}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </nav>
  );
}
