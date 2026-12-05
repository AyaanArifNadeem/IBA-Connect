import type { Metadata } from "next";
import Link from "next/link";
import { ReportsPanel } from "@/components/admin/reports-panel";
import { Pager } from "@/components/directory/pager";
import { getCurrentMember } from "@/lib/auth/session";
import { Role } from "@/lib/generated/prisma/enums";
import { listReports, reportQuerySchema } from "@/lib/services/reports";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports · Admin · IBA Connect" };

/** The report queue (FR8.2, US8.2, wireframe P19 and P20). */
export default async function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const member = await getCurrentMember();
  if (member?.role !== Role.ADMIN) return null; // AdminGate already shows "No access"
  const raw = await searchParams;
  const query = reportQuerySchema.catch({ status: "open", page: 1 }).parse({
    status: typeof raw.status === "string" ? raw.status : undefined,
    page: typeof raw.page === "string" ? raw.page : undefined,
  });
  const result = await listReports(query);
  const params = new URLSearchParams(query.status === "handled" ? { status: "handled" } : {});

  const tab = (status: "open" | "handled", label: string) => (
    <Link
      href={status === "open" ? "/admin/reports" : "/admin/reports?status=handled"}
      aria-current={query.status === status ? "page" : undefined}
      className={cn("rounded-full border px-3 py-1 text-sm", query.status === status ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground hover:text-foreground")}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {tab("open", "Open")}
        {tab("handled", "Handled")}
        <span className="ml-auto text-sm text-muted-foreground" aria-live="polite">
          {result.total} {query.status === "open" ? "open" : "handled"} {result.total === 1 ? "report" : "reports"}
        </span>
      </div>
      <ReportsPanel reports={result.reports} />
      <Pager page={result.page} pages={result.pages} params={params} />
    </div>
  );
}
