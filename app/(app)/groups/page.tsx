import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JoinByLink } from "@/components/groups/join-by-link";
import { RefreshOnRestore } from "@/components/layout/refresh-on-restore";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompletedProfile } from "@/lib/auth/pages";
import { GROUP_TYPE_LABELS } from "@/lib/groups";
import { listMyGroups } from "@/lib/services/groups";

export const metadata: Metadata = { title: "My groups · IBA Connect" };

/** My groups: only the groups you are in (FR5.1, US5.1, wireframe P13). */
export default async function GroupsPage() {
  const member = await requireCompletedProfile();
  const groups = await listMyGroups(member.id);

  return (
    <div className="space-y-5">
      <RefreshOnRestore />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">My groups</h1>
        <Link href="/groups/new" className={buttonVariants()}>
          <Plus aria-hidden /> Create a group
        </Link>
      </div>

      <JoinByLink />

      {groups.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <li key={g.id}>
              {/* relative: the link below stretches over this card only (after:inset-0) */}
              <Card className="relative h-full transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
                <CardHeader>
                  <CardTitle className="flex items-start justify-between gap-2 text-base">
                    <Link href={`/groups/${g.id}`} className="font-semibold after:absolute after:inset-0 focus-visible:outline-none">
                      {g.name}
                    </Link>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {g.unread > 0 ? (
                        <Badge aria-label={`${g.unread} unread ${g.unread === 1 ? "message" : "messages"}`}>{g.unread > 99 ? "99+" : g.unread}</Badge>
                      ) : null}
                      {g.role === "ADMIN" ? <Badge variant="outline">Admin</Badge> : null}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-muted-foreground">
                  <p>
                    {GROUP_TYPE_LABELS[g.type]} · {g.memberCount} {g.memberCount === 1 ? "member" : "members"}
                  </p>
                  {g.description ? <p className="line-clamp-2">{g.description}</p> : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          You are not in any group yet. Create one, or paste an invite link above.{" "}
          <Link href="/groups/new" className="font-medium text-primary underline">
            Create a group
          </Link>
        </div>
      )}
    </div>
  );
}
