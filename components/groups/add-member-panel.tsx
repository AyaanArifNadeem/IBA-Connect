"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestJson } from "@/lib/client/api";

type Candidate = { id: string; name: string; batch: number | null; department: string | null };

/** The admin adds a verified member directly (FR5.2, US5.2, wireframe P15). */
export function AddMemberPanel({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (q.trim().length < 2) return setMessage("Type at least 2 letters of the name");
    setBusy(true);
    const result = await requestJson<Candidate[]>("GET", `/api/v1/groups/${groupId}/candidates?q=${encodeURIComponent(q.trim())}`);
    setBusy(false);
    if (!result.ok) return setMessage(result.error.message);
    setResults(result.data);
  }

  async function add(candidate: Candidate) {
    setBusy(true);
    const result = await requestJson("POST", `/api/v1/groups/${groupId}/members`, { userId: candidate.id });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    toast.success(`${candidate.name} was added`);
    setResults((list) => list?.filter((c) => c.id !== candidate.id) ?? null);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Add a member</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={search} className="flex items-end gap-2" noValidate>
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="add-member-q">Search by name</Label>
            <Input id="add-member-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Sara" />
          </div>
          <Button type="submit" variant="outline" disabled={busy}>
            Search
          </Button>
        </form>
        {message ? (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        ) : null}
        {results ? (
          results.length ? (
            <ul className="divide-y rounded-lg border">
              {results.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{c.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[c.department, c.batch ? `Batch ${c.batch}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Button type="button" size="sm" onClick={() => add(c)} disabled={busy} aria-label={`Add ${c.name}`}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No members found. People already in the group are not shown.</p>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
