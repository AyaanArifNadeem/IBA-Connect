"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { requestJson } from "@/lib/client/api";

/** A member leaves the group (FR5.4). */
export function LeaveButton({ groupId, groupName }: { groupId: string; groupName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    const result = await requestJson("POST", `/api/v1/groups/${groupId}/leave`);
    if (!result.ok) {
      setBusy(false);
      return void toast.error(result.error.message);
    }
    toast.success("You left the group");
    router.push("/groups");
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Leave group
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave {groupName}?</DialogTitle>
            <DialogDescription>You will lose access to the group. You can join again only with a new invite link.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={leave} disabled={busy}>
              {busy ? "Leaving…" : "Leave"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
