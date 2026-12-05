import type { Metadata } from "next";
import Link from "next/link";
import { AddMemberPanel } from "@/components/groups/add-member-panel";
import { InvitePanel } from "@/components/groups/invite-panel";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireGroupPage } from "@/lib/auth/groups";
import { GROUP_TYPE_LABELS } from "@/lib/groups";
import { inviteStatus, listGroupMembers } from "@/lib/services/groups";

export const metadata: Metadata = { title: "Group · IBA Connect" };

/** A group page. Only members get here (FR5.3, US5.4, wireframe P15). */
export default async function GroupPage({ params }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const { group, role } = await requireGroupPage(id);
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
        <ul className="divide-y rounded-xl border bg-card">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <Link href={`/members/${m.id}`} className="font-medium hover:underline">
                  {m.name}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {[m.department, m.batch ? `Batch ${m.batch}` : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              {m.role === "ADMIN" ? <Badge variant="outline">Admin</Badge> : null}
            </li>
          ))}
        </ul>
      </section>

      {isAdmin && invite ? (
        <section aria-label="Admin tools" className="grid gap-4 sm:grid-cols-2">
          <InvitePanel groupId={group.id} initial={invite} />
          <AddMemberPanel groupId={group.id} />
        </section>
      ) : null}
    </div>
  );
}
