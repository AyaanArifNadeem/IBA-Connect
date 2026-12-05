"use client";

import { Download, FileText, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ReportButton } from "@/components/reports/report-button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { requestJson } from "@/lib/client/api";
import { createClient } from "@/lib/supabase/client";
import { ALLOWED_FILE_TYPES_TEXT, FILE_MAX_BYTES, formatBytes, kindFromName } from "@/lib/storage/file-check";

export type GroupFileView = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: string | null;
  canDelete: boolean;
  mine: boolean;
};

type StartResult = { id: string; bucket: string; path: string; token: string; contentType: string };

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The Files tab: upload, download and delete (FR6.1 to FR6.3, wireframe P14). */
export function FilesPanel({ groupId, files }: { groupId: string; files: GroupFileView[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<GroupFileView | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setError(null);
    // Quick checks for a clear message; the server checks the real content again
    if (!kindFromName(file.name)) return setError(`Files must be ${ALLOWED_FILE_TYPES_TEXT}.`);
    if (file.size > FILE_MAX_BYTES) return setError("Files can be at most 25 MB.");
    if (file.size === 0) return setError("This file is empty.");

    setUploading(true);
    try {
      const started = await requestJson<StartResult>("POST", `/api/v1/groups/${groupId}/files`, { name: file.name, size: file.size });
      if (!started.ok) return setError(started.error.message);
      const { bucket, path, token, contentType, id } = started.data;

      const sent = await createClient().storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType });
      if (sent.error) return setError("The upload did not finish. Please try again.");

      const done = await requestJson(`POST`, `/api/v1/groups/${groupId}/files/${id}/complete`);
      if (!done.ok) return setError(done.error.message);
      toast.success("File uploaded");
      router.refresh();
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function download(file: GroupFileView) {
    const result = await requestJson<{ url: string }>("GET", `/api/v1/groups/${groupId}/files/${file.id}/download`);
    if (!result.ok) return void toast.error(result.error.message);
    window.location.assign(result.data.url);
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const result = await requestJson("DELETE", `/api/v1/groups/${groupId}/files/${deleting.id}`);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    toast.success("File deleted");
    setDeleting(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-4">
        <p className="text-sm text-muted-foreground">
          Share {ALLOWED_FILE_TYPES_TEXT}. Up to 25 MB each. Only people in this group can see the files.
        </p>
        <div>
          <input
            ref={input}
            id="group-file-input"
            type="file"
            className="sr-only"
            aria-label="Choose a file to upload"
            accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp,.gif"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <Button type="button" onClick={() => input.current?.click()} disabled={uploading}>
            <Upload aria-hidden /> {uploading ? "Uploading…" : "Upload a file"}
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {files.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <FileText aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{f.name}</p>
                <p className="text-sm text-muted-foreground">
                  {formatBytes(f.sizeBytes)} · {f.uploadedBy ?? "A member"} · {dateText(f.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => download(f)} aria-label={`Download ${f.name}`}>
                  <Download aria-hidden /> Download
                </Button>
                {f.mine ? null : <ReportButton targetType="FILE" targetId={f.id} what={f.name} variant="ghost" />}
                {f.canDelete ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setDeleting(f)} aria-label={`Delete ${f.name}`}>
                    <Trash2 aria-hidden /> Delete
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No files yet. Upload the first one.</div>
      )}

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleting?.name}?</DialogTitle>
            <DialogDescription>Members will no longer see or download this file.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={busy}>
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
