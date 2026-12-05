"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { requestJson } from "@/lib/client/api";

/** Join a group from its invite link (US5.3). */
export function JoinButton({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    const result = await requestJson<{ groupId: string }>("POST", "/api/v1/groups/join", { token });
    if (!result.ok) {
      setBusy(false);
      return setError(result.error.message);
    }
    router.push(`/groups/${result.data.groupId}`);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={join} disabled={busy}>
          {busy ? "Joining…" : "Join group"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/groups")} disabled={busy}>
          No thanks
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
