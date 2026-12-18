import { FrameBand } from "@/components/page-frame";
import { PageHeader } from "@/components/page-header";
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
      <FrameBand className="shrink-0 gap-4 pt-6 sm:pt-8">
        <PageHeader title="Setup" />
        <LinkTabs
          label="Setup"
          tabs={[
            { href: materialsPath(courseId), label: "Materials" },
            { href: briefPath(courseId), label: "Brief", dot: !intakeDone },
          ]}
        />
      </FrameBand>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
