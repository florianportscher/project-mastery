"use client";

import {
  BugIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  SettingsIcon,
} from "lucide-react";
import Link from "next/link";
import { startTransition } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useSettings } from "@/features/auth/components/settings-provider";
import { signOut } from "@/features/auth/server/actions";
import { DEVELOPER_PATH } from "@/lib/developer-paths";

type UserMenuProps = {
  /** Where it sits: the sidebar's footer (default) or a top bar's right end. */
  placement?: "sidebar" | "top-bar";
};

/**
 * The account menu, at the bottom of the app sidebar or in a top bar: the
 * signed-in Student's avatar and name (their email while no name is set),
 * opening a menu with settings and sign-out. It needs a `SidebarProvider` and
 * a `SettingsProvider`, which holds the account.
 */
export function UserMenu({ placement = "sidebar" }: UserMenuProps) {
  const { isMobile } = useSidebar();
  const { email, displayName, developer, openSettings } = useSettings();
  const topBar = placement === "top-bar";
  const label = displayName || email;
  const initial = label?.charAt(0).toUpperCase() || "?";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size={topBar ? "default" : "lg"}
              aria-label="Account menu"
            >
              <Avatar className={topBar ? "size-6" : "size-8"}>
                <AvatarFallback>{initial}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <ChevronsUpDownIcon />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={topBar ? "bottom" : isMobile ? "top" : "right"}
            align="end"
            className="min-w-56"
          >
            {email && (
              <>
                <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
                  {email}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={openSettings}>
                <SettingsIcon />
                Settings
              </DropdownMenuItem>
              {developer && (
                <DropdownMenuItem asChild>
                  <Link href={DEVELOPER_PATH}>
                    <BugIcon />
                    Developer view
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => startTransition(signOut)}>
                <LogOutIcon />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
