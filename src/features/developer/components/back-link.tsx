import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Leads one level up, above a page's title. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-2.5 w-fit" asChild>
      <Link href={href}>
        <ArrowLeftIcon data-icon="inline-start" />
        {label}
      </Link>
    </Button>
  );
}
