import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AcknowledgeButton } from "@/components/reports/acknowledge-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentMember } from "@/lib/auth/session";
import { unseenWarnings } from "@/lib/services/reports";

export const metadata: Metadata = { title: "A message from the team · IBA Connect" };

/** Warnings from the admin team, shown at the next sign-in until the member has read them (FR8.3). */
export default async function WarningsPage() {
  const member = await getCurrentMember();
  if (!member) redirect("/sign-in");
  const warnings = await unseenWarnings(member.id);
  if (warnings.length === 0) redirect("/dashboard");

  return (
    <Card className="mx-auto max-w-xl" role="alert">
      <CardHeader>
        <CardTitle className="text-2xl">
          <h1>{warnings.length === 1 ? "A warning from the IBA Connect team" : "Warnings from the IBA Connect team"}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-3">
          {warnings.map((w) => (
            <li key={w.id} className="rounded-lg border bg-muted/40 p-3 text-sm">
              <p className="whitespace-pre-wrap">{w.message}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                <time dateTime={w.createdAt}>{new Date(w.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</time>
              </p>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Please follow the{" "}
          <Link href="/rules" target="_blank" rel="noopener noreferrer" className="underline">
            community rules
          </Link>
          . If this continues, your account can be suspended.
        </p>
        <AcknowledgeButton />
      </CardContent>
    </Card>
  );
}
