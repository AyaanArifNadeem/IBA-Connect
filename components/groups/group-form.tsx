"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GROUP_DESCRIPTION_MAX, GROUP_NAME_MAX, GROUP_TYPES, GROUP_TYPE_LABELS, type GroupTypeValue } from "@/lib/groups";
import { requestJson } from "@/lib/client/api";
import { cn } from "@/lib/utils";

type Field = "name" | "type" | "description";

/** Create a group (FR5.1, US5.1, wireframe P13). */
export function GroupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState<GroupTypeValue | "">("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const clear = (field: Field) => setErrors((e) => ({ ...e, [field]: undefined }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const missing: Partial<Record<Field, string>> = {};
    if (!name.trim()) missing.name = "Enter a group name";
    if (!type) missing.type = "Choose study or project";
    setErrors(missing);
    setFormError(null);
    if (Object.keys(missing).length) return;

    setSaving(true);
    const result = await requestJson<{ id: string }>("POST", "/api/v1/groups", { name, type, description });
    setSaving(false);

    if (!result.ok) {
      const details = result.error.details as { path: string; message: string }[] | undefined;
      if (Array.isArray(details)) setErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else setFormError(result.error.message);
      return;
    }
    toast.success("Group created");
    router.push(`/groups/${result.data.id}`);
  }

  const error = (field: Field) =>
    errors[field] ? (
      <p id={`group-${field}-error`} className="text-sm text-destructive">
        {errors[field]}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="group-name">Group name</Label>
          <span className="text-xs text-muted-foreground">
            {name.length}/{GROUP_NAME_MAX}
          </span>
        </div>
        <Input
          id="group-name"
          value={name}
          maxLength={GROUP_NAME_MAX}
          onChange={(e) => {
            setName(e.target.value);
            clear("name");
          }}
          placeholder="e.g. Database study circle"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "group-name-error" : undefined}
        />
        {error("name")}
      </div>

      <fieldset aria-describedby={errors.type ? "group-type-error" : undefined}>
        <legend className="mb-2 text-sm font-medium">Type</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {GROUP_TYPES.map((t) => (
            <label
              key={t}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                type === t && "border-primary bg-primary/5",
              )}
            >
              <input
                type="radio"
                name="type"
                value={t}
                checked={type === t}
                onChange={() => {
                  setType(t);
                  clear("type");
                }}
                className="accent-[var(--primary)]"
              />
              {GROUP_TYPE_LABELS[t]}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">The type is only a label. Both types work the same way.</p>
        {error("type")}
      </fieldset>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="group-description">Description (optional)</Label>
          <span className="text-xs text-muted-foreground">
            {description.length}/{GROUP_DESCRIPTION_MAX}
          </span>
        </div>
        <Textarea
          id="group-description"
          rows={4}
          value={description}
          maxLength={GROUP_DESCRIPTION_MAX}
          onChange={(e) => {
            setDescription(e.target.value);
            clear("description");
          }}
          placeholder="What is this group for?"
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? "group-description-error" : undefined}
        />
        {error("description")}
      </div>

      <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
        Groups are private. They never show in the directory or in search. Only members can see them. You will be the group admin.
      </p>

      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Creating…" : "Create group"}
        </Button>
      </div>
    </form>
  );
}
