"use client";

import { MoreHorizontalIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { SidebarLink } from "@/components/sidebar-link";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { chatPath, newChatPath } from "@/features/chat/domain/chat-paths";
import { DeleteChatDialog } from "@/features/chat/components/delete-chat-dialog";
import { RenameChatDialog } from "@/features/chat/components/rename-chat-dialog";
import { useChatList } from "@/features/chat/hooks/use-chat-list";
import type { ChatListItem } from "@/features/chat/types";

/**
 * The Student's Chats in a Course in the sidebar, newest first, with the
 * open one highlighted. Needs a `ChatListProvider` above it.
 */
export function ChatList() {
  const { courseId, chats } = useChatList();
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Chats</SidebarGroupLabel>
      <SidebarGroupAction asChild>
        <Link
          href={newChatPath(courseId)}
          aria-label="New chat"
          title="New chat"
          onClick={() => {
            if (isMobile) setOpenMobile(false);
          }}
        >
          <PlusIcon />
        </Link>
      </SidebarGroupAction>
      <SidebarGroupContent role="navigation" aria-label="Chats">
        {chats.length === 0 ? (
          <p className="px-2 text-sm text-muted-foreground">No chats yet.</p>
        ) : (
          <SidebarMenu>
            {chats.map((chat) => (
              <ChatListEntry
                key={chat.id}
                chat={chat}
                href={chatPath(courseId, chat.id)}
                isOpen={pathname === chatPath(courseId, chat.id)}
              />
            ))}
          </SidebarMenu>
        )}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function ChatListEntry({
  chat,
  href,
  isOpen,
}: {
  chat: ChatListItem;
  href: string;
  isOpen: boolean;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);

  return (
    <SidebarMenuItem>
      <SidebarLink href={href} isActive={isOpen}>
        <span>{chat.label}</span>
      </SidebarLink>
      <RowActionsMenu
        label="Chat actions"
        onRename={() => setDialog("rename")}
        onDelete={() => setDialog("delete")}
        trigger={
          <SidebarMenuAction showOnHover aria-label="Chat actions">
            <MoreHorizontalIcon />
          </SidebarMenuAction>
        }
        side={isMobile ? "bottom" : "right"}
        align={isMobile ? "end" : "start"}
      />
      <RenameChatDialog
        chat={chat}
        open={dialog === "rename"}
        onOpenChange={(open) => setDialog(open ? "rename" : null)}
      />
      <DeleteChatDialog
        chat={chat}
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        isOpen={isOpen}
        // The Student lands on a new Chat, without the slide-over.
        onLeave={() => setOpenMobile(false)}
      />
    </SidebarMenuItem>
  );
}
