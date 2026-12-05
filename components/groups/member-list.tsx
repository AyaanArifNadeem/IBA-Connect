"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { requestJson } from "@/lib/client/api";

export type GroupMemberView = { id: string; name: string; batch: number | null; department: string | null; role: "ADMIN" | "MEMBER" };

type Props = { groupId: string; members: GroupMemberView[]; isAdmin: boolean; viewerId: string };

/** The people in a group; the admin can remove members (FR5.4, wireframe P15). */
export function MemberList({ groupId, members, isAdmin, viewerId }: Props) {
  const router = useRouter();
  const [removing, setRemoving] = useState<GroupMemberView | null>(null);
  const [handingTo, setHandingTo] = useState<GroupMemberView | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    const result = await requestJson("DELETE", `/api/v1/groups/${groupId}/members/${removing.id}`);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    toast.success(`${removing.name} was removed`);
    setRemoving(null);
    router.refresh();
  }

  async function handOver() {
    if (!handingTo) return;
    setBusy(true);
    const result = await requestJson("POST", `/api/v1/groups/${groupId}/transfer`, { userId: handingTo.id });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    toast.success(`${handingTo.name} is now the group admin`);
    setHandingTo(null);
    router.refresh();
  }

  return (
    <>
      <ul className="divide-y rounded-xl border bg-card">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <Link href={`/members/${m.id}`} className="font-medium hover:underline">
                {m.name}
                {m.id === viewerId ? " (you)" : ""}
              </Link>
              <p className="text-sm text-muted-foreground">{[m.department, m.batch ? `Batch ${m.batch}` : null].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="flex items-center gap-2">
              {m.role === "ADMIN" ? <Badge variant="outline">Admin</Badge> : null}
              {isAdmin && m.id !== viewerId ? (
                <>
                  <Button type="button" size="sm" variant="outline" onClick={() => setHandingTo(m)} aria-label={`Make ${m.name} the admin`}>
                    Make admin
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setRemoving(m)} aria-label={`Remove ${m.name}`}>
                    Remove
                  </Button>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>They will lose access to the group. They can join again only with a new invite link or if you add them.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={busy}>
              {busy ? "Removing…" : "Remove"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={handingTo !== null} onOpenChange={(open) => !open && setHandingTo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make {handingTo?.name} the admin?</DialogTitle>
            <DialogDescription>
              They will manage the group, its invite link and its members. You will become a normal member and cannot undo this yourself.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setHandingTo(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={handOver} disabled={busy}>
              {busy ? "Saving…" : "Make admin"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
