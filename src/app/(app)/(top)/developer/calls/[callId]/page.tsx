import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { CallView } from "@/features/developer";
import { getCall } from "@/features/developer/server";
import { callPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "AI call",
};

export default async function CallPage({
  params,
}: PageProps<"/developer/calls/[callId]">) {
  const { callId } = await params;
  await requireDeveloper(callPath(callId));
  const detail = await getCall(callId);
  if (!detail) notFound();

  return <CallView detail={detail} />;
}
