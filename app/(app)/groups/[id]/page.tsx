import type { Metadata } from "next";
import { FilesPanel } from "@/components/groups/files-panel";
import { GroupHeader } from "@/components/groups/group-header";
import { requireGroupPage } from "@/lib/auth/groups";
import { listFiles } from "@/lib/services/group-files";

export const metadata: Metadata = { title: "Group files · IBA Connect" };

/** A group's Files tab. Only members get here (FR5.3, FR6.2, US5.4, wireframe P14). */
export default async function GroupFilesPage({ params }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const { member, group, role } = await requireGroupPage(id);
  const isAdmin = role === "ADMIN";
  const files = await listFiles(group.id, member.id, isAdmin);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <GroupHeader group={group} isAdmin={isAdmin} active="files" />
      <FilesPanel groupId={group.id} files={files} />
    </div>
  );
}
