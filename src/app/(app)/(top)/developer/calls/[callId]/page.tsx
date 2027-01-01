import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { ConversationView } from "@/features/developer";
import { getConversation } from "@/features/developer/server";
import { callPath, conversationPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "AI conversation",
};

export default async function ConversationPage({
  params,
}: PageProps<"/developer/calls/[callId]">) {
  const { callId } = await params;
  await requireDeveloper(callPath(callId));
  const conversation = await getConversation(callId);
  if (!conversation) notFound();
  const first = conversation.calls[0]!.call.id;
  if (first !== callId) redirect(conversationPath(first, callId));

  return <ConversationView conversation={conversation} />;
}
