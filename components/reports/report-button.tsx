"use client";

import { Flag } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestJson } from "@/lib/client/api";
import { REPORT_REASON_MAX, type ReportTargetValue } from "@/lib/reports";
import { cn } from "@/lib/utils";

type Props = {
  targetType: ReportTargetValue;
  targetId: string;
  /** "this post", "Sara Khan's profile": shown in the dialog */
  what: string;
  /** Text on the button (default "Report") */
  label?: string;
  variant?: "outline" | "ghost";
  className?: string;
};

/** Report something to the admin team with a reason (FR8.1, US8.1, wireframe P19). */
export function ReportButton({ targetType, targetId, what, label = "Report", variant = "outline", className }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close(next: boolean) {
    setOpen(next);
    if (!next) {
      setReason("");
      setError(null);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setError("Give a reason");
    setBusy(true);
    setError(null);
    const result = await requestJson("POST", "/api/v1/reports", { targetType, targetId, reason });
    setBusy(false);
    if (!result.ok) {
      const details = result.error.details as { message: string }[] | undefined;
      return setError(Array.isArray(details) && details[0] ? details[0].message : result.error.message);
    }
    toast.success("Report sent. The team will review it.");
    close(false);
  }

  return (
    <>
      <Button type="button" size="sm" variant={variant} className={cn(className)} onClick={() => setOpen(true)} aria-label={`${label} ${what}`}>
        <Flag aria-hidden /> {label}
      </Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent>
          <form onSubmit={submit} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Report {what}</DialogTitle>
              <DialogDescription>Tell the team what is wrong. Only the admin team sees your report. The person is not told that you reported them.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="report-reason">Reason</Label>
                <span className="text-xs text-muted-foreground">
                  {reason.length}/{REPORT_REASON_MAX}
                </span>
              </div>
              <Textarea
                id="report-reason"
                rows={4}
                value={reason}
                maxLength={REPORT_REASON_MAX}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "report-reason-error" : undefined}
              />
              {error ? (
                <p id="report-reason-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Sending…" : "Send report"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
