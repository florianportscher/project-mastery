import { LinkTabs } from "@/components/link-tabs";
import { briefPath } from "@/features/brief";
import { getIntakeDone } from "@/features/brief/server";
import { materialsPath } from "@/features/courses";

/**
 * The Course's Setup page: a header and two tabs, Materials and Brief, each
 * its own page. The Brief's tab shows a dot until the Brief is done. Like the
 * Course layout it only reads: each page guards itself.
 */
export default async function SetupLayout({
  children,
  params,
}: LayoutProps<"/courses/[courseId]">) {
  const { courseId } = await params;
  const intakeDone = await getIntakeDone(courseId);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-5xl shrink-0 flex-col gap-4 px-4 pt-8 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Setup</h1>
        <LinkTabs
          label="Setup"
          tabs={[
            { href: materialsPath(courseId), label: "Materials" },
            { href: briefPath(courseId), label: "Brief", dot: !intakeDone },
          ]}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
