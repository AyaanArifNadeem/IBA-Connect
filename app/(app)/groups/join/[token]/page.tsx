import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { JoinButton } from "@/components/groups/join-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompletedProfile } from "@/lib/auth/pages";
import { GROUP_TYPE_LABELS } from "@/lib/groups";
import { INVITE_NOT_VALID, findGroupByInvite, findMembership } from "@/lib/services/groups";

export const metadata: Metadata = { title: "Join a group · IBA Connect", robots: { index: false } };

/** Open an invite link (FR5.2, US5.3). Signed-in, verified members only; bad links are refused. */
export default async function JoinGroupPage({ params }: PageProps<"/groups/join/[token]">) {
  const member = await requireCompletedProfile();
  const { token } = await params;
  const group = await findGroupByInvite(token);

  if (group && (await findMembership(member.id, group.id))) redirect(`/groups/${group.id}`);

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="text-2xl">
          <h1>{group ? "Join this group?" : "Link not valid"}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {group ? (
          <>
            <div className="space-y-1">
              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                {group.name} <Badge variant="outline">{GROUP_TYPE_LABELS[group.type]}</Badge>
              </p>
              {group.description ? <p className="text-sm text-muted-foreground">{group.description}</p> : null}
              <p className="text-sm text-muted-foreground">
                {group.memberCount} {group.memberCount === 1 ? "member" : "members"}
              </p>
            </div>
            <JoinButton token={token} />
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{INVITE_NOT_VALID} Ask the group admin for a new link.</p>
            <Link href="/groups" className={buttonVariants({ variant: "outline" })}>
              Go to My groups
            </Link>
          </>
        )}
      </CardContent>
    </Card>
  );
}
