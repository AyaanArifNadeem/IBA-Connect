"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { requestJson } from "@/lib/client/api";

/** The admin hands the admin role to another member (FR5.5, wireframe P15). */
export function TransferAdminPanel({ groupId, others }: { groupId: string; others: { id: string; name: string }[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const target = others.find((m) => m.id === chosen) ?? null;

  async function transfer() {
    if (!target) return;
    setBusy(true);
    const result = await requestJson("POST", `/api/v1/groups/${groupId}/transfer`, { userId: target.id });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    toast.success(`${target.name} is now the group admin`);
    setConfirming(false);
    setChosen("");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Admin</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {others.length ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="transfer-to">Transfer admin to…</Label>
              <NativeSelect id="transfer-to" value={chosen} onChange={(e) => setChosen(e.target.value)}>
                <option value="">Choose a member</option>
                {others.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={!target} onClick={() => setConfirming(true)}>
              Transfer
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Add another member before you can hand over the admin role.</p>
        )}
      </CardContent>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make {target?.name} the admin?</DialogTitle>
            <DialogDescription>
              They will manage the group, its invite link and its members. You will become a normal member and cannot undo this yourself.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={transfer} disabled={busy}>
              {busy ? "Saving…" : "Transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
