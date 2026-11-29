"use client";

import { SettingsIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarLink } from "@/components/sidebar-link";
import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";

/**
 * The sidebar's Setup link: it opens `href`, the first tab of the Course's
 * Setup page, and is current on any of the Setup page's `paths`.
 */
export function SetupLink({ href, paths }: { href: string; paths: string[] }) {
  const pathname = usePathname();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarLink href={href} isActive={paths.includes(pathname)}>
          <SettingsIcon />
          <span>Setup</span>
        </SidebarLink>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
