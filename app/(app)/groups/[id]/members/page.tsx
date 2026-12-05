import type { Metadata } from "next";
import { AddMemberPanel } from "@/components/groups/add-member-panel";
import { DeleteGroupButton } from "@/components/groups/delete-group-button";
import { GroupHeader } from "@/components/groups/group-header";
import { InvitePanel } from "@/components/groups/invite-panel";
import { LeaveButton } from "@/components/groups/leave-button";
import { MemberList } from "@/components/groups/member-list";
import { TransferAdminPanel } from "@/components/groups/transfer-admin-panel";
import { ReportButton } from "@/components/reports/report-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGroupPage } from "@/lib/auth/groups";
import { inviteStatus, listGroupMembers } from "@/lib/services/groups";

export const metadata: Metadata = { title: "Group members · IBA Connect" };

/** A group's Members & settings tab (FR5.2 to FR5.5, wireframe P15). */
export default async function GroupMembersPage({ params }: PageProps<"/groups/[id]/members">) {
  const { id } = await params;
  const { member, group, role } = await requireGroupPage(id);
  const isAdmin = role === "ADMIN";
  const [members, invite] = await Promise.all([listGroupMembers(group.id), isAdmin ? inviteStatus(group.id) : null]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <GroupHeader group={group} isAdmin={isAdmin} active="members" />

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <section aria-labelledby="members-heading" className="space-y-4">
          {isAdmin ? <AddMemberPanel groupId={group.id} /> : null}
          <h2 id="members-heading" className="text-lg font-semibold">
            Members ({members.length})
          </h2>
          <MemberList groupId={group.id} members={members} isAdmin={isAdmin} viewerId={member.id} />
        </section>

        <aside aria-label="Group settings" className="space-y-4">
          {isAdmin && invite ? <InvitePanel groupId={group.id} initial={invite} /> : null}
          {isAdmin ? <TransferAdminPanel groupId={group.id} others={members.filter((m) => m.id !== member.id).map((m) => ({ id: m.id, name: m.name }))} /> : null}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Leave / delete</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              {isAdmin ? (
                <>
                  <p>Deleting the group removes it for everyone. To leave instead, transfer the admin role first.</p>
                  <DeleteGroupButton groupId={group.id} groupName={group.name} />
                </>
              ) : (
                <>
                  <p>You will lose access to the group and its files.</p>
                  <div className="flex flex-wrap gap-2">
                    <LeaveButton groupId={group.id} groupName={group.name} />
                    <ReportButton targetType="GROUP" targetId={group.id} what="this group" />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
