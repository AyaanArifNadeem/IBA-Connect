"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestJson } from "@/lib/client/api";
import { REPORT_TARGET_LABELS, WARNING_MAX, type ReportTargetValue } from "@/lib/reports";

export type ReportView = {
  id: string;
  targetType: ReportTargetValue;
  reason: string;
  snapshot: string;
  status: "OPEN" | "ACTIONED" | "DISMISSED";
  createdAt: string;
  handledAt: string | null;
  handledBy: string | null;
  reporter: { id: string; name: string };
  subject: { id: string; name: string; suspended: boolean; isAdmin: boolean } | null;
  canHide: boolean;
};

type Pending = { report: ReportView; action: "HIDE" | "WARN" | "SUSPEND" | "DISMISS" };

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const STATUS_TEXT = { OPEN: "Open", ACTIONED: "Action taken", DISMISSED: "Dismissed" } as const;
const CONFIRM_TEXT = {
  HIDE: { title: "Hide or remove this item?", body: "Members will no longer see it. The report is kept with your decision.", button: "Hide or remove" },
  SUSPEND: { title: "Suspend this member?", body: "They are signed out and cannot sign in. You can reinstate them later under Suspended members.", button: "Suspend" },
  DISMISS: { title: "Dismiss this report?", body: "No action is taken. The report moves to Handled.", button: "Dismiss" },
  WARN: { title: "Warn this member", body: "They will see your message at their next sign-in.", button: "Send warning" },
} as const;

/** The report queue: review each report and hide or remove, warn, suspend or dismiss (FR8.2, US8.2, US8.3, wireframe P19). */
export function ReportsPanel({ reports }: { reports: ReportView[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setPending(null);
    setMessage("");
    setError(null);
  }

  async function confirm() {
    if (!pending) return;
    if (pending.action === "WARN" && message.trim().length < 3) return setError("Write the warning");
    setBusy(true);
    const body = pending.action === "WARN" ? { action: "WARN", message } : { action: pending.action };
    const result = await requestJson("POST", `/api/v1/admin/reports/${pending.report.id}/actions`, body);
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    toast.success("Done. The action is in the audit log.");
    close();
    router.refresh();
  }

  if (reports.length === 0) {
    return <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No reports here.</div>;
  }

  const chosen = pending ? CONFIRM_TEXT[pending.action] : null;
  return (
    <>
      <ul className="space-y-3">
        {reports.map((r) => (
          <li key={r.id} className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{REPORT_TARGET_LABELS[r.targetType]}</Badge>
              <span className="text-sm font-medium">{r.subject ? `About ${r.subject.name}` : "No member found"}</span>
              {r.subject?.suspended ? <Badge variant="destructive">Suspended</Badge> : null}
              <span className="ml-auto text-xs text-muted-foreground">
                {r.reporter.name} · {dateText(r.createdAt)}
              </span>
            </div>
            <p className="text-sm">
              <span className="font-medium">Reason: </span>
              {r.reason}
            </p>
            <blockquote className="rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap text-muted-foreground">{r.snapshot}</blockquote>

            {r.status === "OPEN" ? (
              <div className="flex flex-wrap gap-2">
                {r.canHide ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setPending({ report: r, action: "HIDE" })}>
                    Hide / remove
                  </Button>
                ) : null}
                <Button type="button" size="sm" variant="outline" disabled={!r.subject} onClick={() => setPending({ report: r, action: "WARN" })}>
                  Warn
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!r.subject || r.subject.isAdmin || r.subject.suspended}
                  onClick={() => setPending({ report: r, action: "SUSPEND" })}
                >
                  Suspend
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPending({ report: r, action: "DISMISS" })}>
                  Dismiss
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {STATUS_TEXT[r.status]}
                {r.handledBy ? ` by ${r.handledBy}` : ""}
                {r.handledAt ? ` on ${dateText(r.handledAt)}` : ""}. See the audit log for what was done.
              </p>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{chosen?.title}</DialogTitle>
            <DialogDescription>{chosen?.body}</DialogDescription>
          </DialogHeader>
          {pending?.action === "WARN" ? (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="warning-message">Warning for {pending.report.subject?.name}</Label>
                <span className="text-xs text-muted-foreground">
                  {message.length}/{WARNING_MAX}
                </span>
              </div>
              <Textarea id="warning-message" rows={4} maxLength={WARNING_MAX} value={message} onChange={(e) => { setMessage(e.target.value); setError(null); }} />
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="button" variant={pending?.action === "SUSPEND" || pending?.action === "HIDE" ? "destructive" : "default"} onClick={confirm} disabled={busy}>
              {busy ? "Saving…" : chosen?.button}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
