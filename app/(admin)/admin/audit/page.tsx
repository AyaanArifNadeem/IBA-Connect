import type { Metadata } from "next";
import { Pager } from "@/components/directory/pager";
import { getCurrentMember } from "@/lib/auth/session";
import { Role } from "@/lib/generated/prisma/enums";
import { auditQuerySchema, listAuditLog } from "@/lib/services/reports";

export const metadata: Metadata = { title: "Audit log · Admin · IBA Connect" };

const ACTION_TEXT: Record<string, string> = {
  "report.hide": "Hid or removed reported content",
  "report.warn": "Warned a member",
  "report.suspend": "Suspended a member",
  "report.dismiss": "Dismissed a report",
  "member.reinstate": "Reinstated a suspended member",
};

/** Short, readable text for what an action touched. */
function detailText(details: unknown): string {
  if (!details || typeof details !== "object") return "";
  const d = details as Record<string, unknown>;
  const parts = [d.targetType ? `Item: ${String(d.targetType).toLowerCase()}` : null, typeof d.message === "string" ? `Message: “${d.message}”` : null].filter(Boolean);
  return parts.join(" · ");
}

/** Every admin action: who, what, when and which item (FR8.4, wireframe P20). */
export default async function AdminAuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const member = await getCurrentMember();
  if (member?.role !== Role.ADMIN) return null; // AdminGate already shows "No access"
  const raw = await searchParams;
  const { page } = auditQuerySchema.catch({ page: 1 }).parse({ page: typeof raw.page === "string" ? raw.page : undefined });
  const log = await listAuditLog(page);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {log.total} {log.total === 1 ? "action" : "actions"}, newest first
      </p>
      {log.actions.length ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2">When</th>
                <th scope="col" className="px-3 py-2">Who</th>
                <th scope="col" className="px-3 py-2">What</th>
                <th scope="col" className="px-3 py-2">Item</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {log.actions.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <time dateTime={a.createdAt}>{new Date(a.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time>
                  </td>
                  <td className="px-3 py-2">{a.admin}</td>
                  <td className="px-3 py-2">{ACTION_TEXT[a.action] ?? a.action}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    <span className="block">{a.targetType} <span className="font-mono text-xs">{a.targetId.slice(0, 8)}</span></span>
                    <span className="block text-xs">{detailText(a.details)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No admin actions yet.</div>
      )}
      <Pager page={log.page} pages={log.pages} params={new URLSearchParams()} />
    </div>
  );
}
