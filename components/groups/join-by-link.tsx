"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestJson } from "@/lib/client/api";
import { inviteTokenFromInput } from "@/lib/groups";

/** Paste an invite link to join a group (US5.3, wireframe P13). */
export function JoinByLink() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const token = inviteTokenFromInput(text);
    if (!token) return setError("Paste the whole invite link you were sent.");
    setBusy(true);
    const result = await requestJson<{ groupId: string }>("POST", "/api/v1/groups/join", { token });
    if (!result.ok) {
      setBusy(false);
      return setError(result.error.message);
    }
    router.push(`/groups/${result.data.groupId}`);
  }

  return (
    <form onSubmit={join} noValidate className="space-y-2 rounded-xl border bg-card p-4">
      <Label htmlFor="paste-invite">Paste an invite link</Label>
      <div className="flex gap-2">
        <Input
          id="paste-invite"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder="https://…/groups/join/…"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "paste-invite-error" : undefined}
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Joining…" : "Join"}
        </Button>
      </div>
      {error ? (
        <p id="paste-invite-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
