import Link from "next/link";
import { Logo } from "@/components/logo";
import { SidebarProvider } from "@/components/ui/sidebar";
import { SettingsProvider, UserMenu } from "@/features/auth";
import { getDisplayName } from "@/features/auth/server";
import { COURSE_LIST_PATH } from "@/features/courses";
import { getUser } from "@/lib/auth/user";

/**
 * Shell of the Course list: the page fills the width under a plain top bar
 * with the logo and the account menu, no sidebar. It only reads the user: the
 * page calls `requireUser` with its own path, so signing in returns there.
 */
export default async function CourseListLayout({
  children,
}: LayoutProps<"/courses">) {
  const [user, displayName] = await Promise.all([getUser(), getDisplayName()]);

  return (
    <SettingsProvider email={user?.email} displayName={displayName}>
      {/* The account menu is built from the sidebar's parts, which need it. */}
      <SidebarProvider className="h-svh min-h-0 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-4">
          <Link
            href={COURSE_LIST_PATH}
            className="rounded-md px-1 py-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo />
          </Link>
          {user && (
            <div className="w-56 max-w-[60vw]">
              <UserMenu
                email={user.email}
                displayName={displayName}
                placement="top-bar"
              />
            </div>
          )}
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {children}
        </div>
      </SidebarProvider>
    </SettingsProvider>
  );
}
