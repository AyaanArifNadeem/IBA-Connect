import type { Metadata } from "next";
import { GroupForm } from "@/components/groups/group-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompletedProfile } from "@/lib/auth/pages";

export const metadata: Metadata = { title: "Create a group · IBA Connect" };

/** Create a group (FR5.1, US5.1, wireframe P13). */
export default async function NewGroupPage() {
  await requireCompletedProfile();
  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle className="text-2xl">
          <h1>Create a group</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <GroupForm />
      </CardContent>
    </Card>
  );
}
