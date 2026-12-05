import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { GROUP_TYPE_LABELS, type GroupTypeValue } from "@/lib/groups";
import { cn } from "@/lib/utils";

type Props = {
  group: { id: string; name: string; type: GroupTypeValue; description: string | null };
  isAdmin: boolean;
  active: "files" | "chat" | "members";
};

/** Group name and its three tabs: Files (wireframe P14), Chat and Members & settings (P15). */
export function GroupHeader({ group, isAdmin, active }: Props) {
  const tab = (key: Props["active"], href: string, label: string) => (
    <Link
      href={href}
      aria-current={active === key ? "page" : undefined}
      className={cn(
        "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
        active === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <header className="space-y-3">
      <Link href="/groups" className="text-sm text-muted-foreground hover:text-foreground">
        ← My groups
      </Link>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{group.name}</h1>
          <Badge variant="outline">{GROUP_TYPE_LABELS[group.type]}</Badge>
          {isAdmin ? <Badge>Admin</Badge> : null}
        </div>
        {group.description ? <p className="text-sm text-muted-foreground">{group.description}</p> : null}
      </div>
      <nav aria-label="Group" className="flex gap-1 border-b">
        {tab("files", `/groups/${group.id}`, "Files")}
        {tab("chat", `/groups/${group.id}/chat`, "Chat")}
        {tab("members", `/groups/${group.id}/members`, "Members & settings")}
      </nav>
    </header>
  );
}
