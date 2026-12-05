"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { requestJson } from "@/lib/client/api";

/** The member has read the warnings and continues to the dashboard (FR8.3). */
export function AcknowledgeButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function acknowledge() {
    setBusy(true);
    const result = await requestJson("POST", "/api/v1/warnings/ack");
    if (!result.ok) {
      setBusy(false);
      return setError(result.error.message);
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <Button type="button" onClick={acknowledge} disabled={busy}>
        {busy ? "Saving…" : "I understand"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
