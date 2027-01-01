import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { CallRecordView } from "@/features/developer";
import { getCall } from "@/features/developer/server";
import { callRecordPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Raw record",
};

export default async function CallRecordPage({
  params,
}: PageProps<"/developer/calls/[callId]/record">) {
  const { callId } = await params;
  await requireDeveloper(callRecordPath(callId));
  const detail = await getCall(callId);
  if (!detail) notFound();

  return <CallRecordView detail={detail} />;
}
