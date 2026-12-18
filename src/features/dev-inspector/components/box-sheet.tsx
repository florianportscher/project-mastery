"use client";

import type { ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

/**
 * The panel of one box of How tutoring works, beside the page: the box is
 * in the URL (`?box=`), so the page behind keeps its place and closing
 * only drops it. The page stays usable, so another box opens in its place;
 * on a phone the panel covers the page.
 */
export function BoxSheet({
  title,
  mark,
  children,
}: {
  title: string;
  mark: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const close = () => {
    const params = new URLSearchParams(searchParams);
    params.delete("box");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };
  return (
    <Sheet open modal={false} onOpenChange={(open) => !open && close()}>
      <SheetContent
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="pr-12">
          <SheetTitle className="flex items-center gap-2">
            {title} {mark}
          </SheetTitle>
          <SheetDescription className="sr-only">
            How this step of tutoring works.
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
