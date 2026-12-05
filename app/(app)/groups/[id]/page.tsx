import type { Metadata } from "next";
import Link from "next/link";
import { AddMemberPanel } from "@/components/groups/add-member-panel";
import { DeleteGroupButton } from "@/components/groups/delete-group-button";
import { InvitePanel } from "@/components/groups/invite-panel";
import { LeaveButton } from "@/components/groups/leave-button";
import { MemberList } from "@/components/groups/member-list";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGroupPage } from "@/lib/auth/groups";
import { GROUP_TYPE_LABELS } from "@/lib/groups";
import { inviteStatus, listGroupMembers } from "@/lib/services/groups";

export const metadata: Metadata = { title: "Group · IBA Connect" };

/** A group page. Only members get here (FR5.3, US5.4, wireframe P15). */
export default async function GroupPage({ params }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const { member, group, role } = await requireGroupPage(id);
  const isAdmin = role === "ADMIN";
  const [members, invite] = await Promise.all([listGroupMembers(group.id), isAdmin ? inviteStatus(group.id) : null]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/groups" className="text-sm text-muted-foreground hover:text-foreground">
        ← My groups
      </Link>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-2xl">
            <h1>{group.name}</h1>
            <Badge variant="outline">{GROUP_TYPE_LABELS[group.type]}</Badge>
            {isAdmin ? <Badge>Admin</Badge> : null}
          </CardTitle>
        </CardHeader>
        {group.description ? <CardContent className="text-sm text-muted-foreground">{group.description}</CardContent> : null}
      </Card>

      <section aria-labelledby="members-heading" className="space-y-3">
        <h2 id="members-heading" className="text-lg font-semibold">
          Members ({members.length})
        </h2>
        <MemberList groupId={group.id} members={members} isAdmin={isAdmin} viewerId={member.id} />
      </section>

      {isAdmin && invite ? (
        <section aria-label="Admin tools" className="grid gap-4 sm:grid-cols-2">
          <InvitePanel groupId={group.id} initial={invite} />
          <AddMemberPanel groupId={group.id} />
        </section>
      ) : null}

      <div>
        {isAdmin ? (
          <DeleteGroupButton groupId={group.id} groupName={group.name} />
        ) : (
          <LeaveButton groupId={group.id} groupName={group.name} />
        )}
      </div>
    </div>
  );
}
