"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requestJson } from "@/lib/client/api";

type Invite = { active: boolean; url: string | null; expiresAt: string | null };
type Props = { groupId: string; initial: Invite };

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The admin's invite link: make, replace or turn off (FR5.2, FR5.4, US5.2, wireframe P15). */
export function InvitePanel({ groupId, initial }: Props) {
  const router = useRouter();
  const [invite, setInvite] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function make() {
    setBusy(true);
    const result = await requestJson<{ url: string; expiresAt: string }>("POST", `/api/v1/groups/${groupId}/invite`);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    setInvite({ active: true, url: result.data.url, expiresAt: result.data.expiresAt });
    toast.success(invite.active ? "New link made. The old link no longer works." : "Invite link made");
  }

  async function turnOff() {
    setBusy(true);
    const result = await requestJson("DELETE", `/api/v1/groups/${groupId}/invite`);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    setInvite({ active: false, url: null, expiresAt: null });
    toast.success("Invite link revoked");
    router.refresh();
  }

  async function copy() {
    if (!invite.url) return;
    try {
      await navigator.clipboard.writeText(invite.url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Invite link</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {invite.active && invite.expiresAt
            ? `A link is on. It works until ${dateText(invite.expiresAt)}.`
            : "There is no working link. Make one and share it with the people you want in the group."}
        </p>
        {invite.url ? (
          <div className="flex items-center gap-2">
            <input
              readOnly
              aria-label="Invite link"
              value={invite.url}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border bg-muted px-3 py-2 text-xs"
            />
            <Button type="button" variant="outline" size="sm" onClick={copy}>
              <Copy aria-hidden /> Copy
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={make} disabled={busy}>
            {invite.active ? "Regenerate" : "Make an invite link"}
          </Button>
          {invite.active ? (
            <Button type="button" size="sm" variant="outline" onClick={turnOff} disabled={busy}>
              Revoke
            </Button>
          ) : null}
        </div>
        {invite.active ? <p className="text-xs text-muted-foreground">Regenerate makes a new link and stops the old one at once. Revoke turns the link off.</p> : null}
      </CardContent>
    </Card>
  );
}
