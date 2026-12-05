import type { Metadata } from "next";
import { SuspendedPanel } from "@/components/admin/suspended-panel";
import { getCurrentMember } from "@/lib/auth/session";
import { Role } from "@/lib/generated/prisma/enums";
import { listSuspendedMembers } from "@/lib/services/reports";

export const metadata: Metadata = { title: "Suspended members · Admin · IBA Connect" };

/** Suspended members and the Reinstate button (FR8.2, US8.2, wireframe P20). */
export default async function AdminSuspendedPage() {
  const member = await getCurrentMember();
  if (member?.role !== Role.ADMIN) return null; // AdminGate already shows "No access"
  return <SuspendedPanel members={await listSuspendedMembers()} />;
}
