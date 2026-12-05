"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { requestJson } from "@/lib/client/api";

export type SuspendedMemberView = { id: string; name: string; batch: number | null; department: string | null };

/** Suspended members, each with a Reinstate button that asks first (FR8.2, US8.2, wireframe P20). */
export function SuspendedPanel({ members }: { members: SuspendedMemberView[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<SuspendedMemberView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setChosen(null);
    setError(null);
  }

  async function reinstate() {
    if (!chosen) return;
    setBusy(true);
    const result = await requestJson("POST", `/api/v1/admin/members/${chosen.id}/reinstate`);
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    toast.success(`${chosen.name} can sign in again. The action is in the audit log.`);
    close();
    router.refresh();
  }

  if (members.length === 0) {
    return <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No members are suspended.</div>;
  }

  return (
    <>
      <ul className="divide-y rounded-xl border bg-card">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <p className="font-medium">{m.name}</p>
              <p className="text-sm text-muted-foreground">{[m.department, m.batch ? `Batch ${m.batch}` : null].filter(Boolean).join(" · ")}</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setChosen(m)} aria-label={`Reinstate ${m.name}`}>
              Reinstate
            </Button>
          </li>
        ))}
      </ul>

      <Dialog open={chosen !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reinstate {chosen?.name}?</DialogTitle>
            <DialogDescription>They can sign in and use IBA Connect again. Their earlier warnings and reports stay on record.</DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="button" onClick={reinstate} disabled={busy}>
              {busy ? "Saving…" : "Reinstate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
