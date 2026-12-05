import type { Metadata } from "next";
import { GroupChat } from "@/components/groups/group-chat";
import { GroupHeader } from "@/components/groups/group-header";
import { requireGroupPage } from "@/lib/auth/groups";
import { listGroupMessages, markGroupRead } from "@/lib/services/group-messages";

export const metadata: Metadata = { title: "Group chat · IBA Connect" };

/** A group's Chat tab. Only members get here (FR5.6, US5.5). Opening it marks the chat as read. */
export default async function GroupChatPage({ params }: PageProps<"/groups/[id]/chat">) {
  const { id } = await params;
  const { member, group, role } = await requireGroupPage(id);
  const [messages] = await Promise.all([listGroupMessages(group.id, member.id), markGroupRead(group.id, member.id)]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <GroupHeader group={group} isAdmin={role === "ADMIN"} active="chat" />
      <GroupChat groupId={group.id} groupName={group.name} initialMessages={messages} />
    </div>
  );
}
