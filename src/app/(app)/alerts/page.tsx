import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listNotifications } from "@/lib/data";
import { markAllRead } from "@/lib/actions";
import { timeAgo } from "@/lib/dates";
import { SubmitButton } from "@/components/forms";
import { Icon, PageHeader } from "@/components/ui";

const ICONS: Record<string, string> = {
  assigned: "tasks", mention: "chat", comment: "chat", completed: "check",
  urgent: "flag", reminder: "clock", digest: "bell",
};

export default async function AlertsPage() {
  const me = await requireUser();
  const items = await listNotifications(me.id);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHeader
        title="Alerts"
        action={
          unread > 0 ? (
            <form action={markAllRead}>
              <SubmitButton className="btn btn-sm" pendingText="…">Mark all read</SubmitButton>
            </form>
          ) : undefined
        }
      />
      {items.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <p className="text-lg font-semibold text-slate-900">No alerts yet.</p>
          <p className="mt-1 text-slate-600">
            You’ll see a note here when someone gives you a task, tags you, or comments.
          </p>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100 overflow-hidden">
          {items.map((n) => {
            const inner = (
              <>
                <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${n.kind === "urgent" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>
                  <Icon name={ICONS[n.kind] ?? "bell"} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block break-words ${n.read_at ? "text-slate-600" : "font-semibold text-slate-900"}`}>{n.body}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{timeAgo(n.created_at)}</span>
                </span>
                {!n.read_at && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600"><span className="sr-only">Unread</span></span>}
              </>
            );
            return (
              <li key={n.id} className={n.read_at ? "" : "bg-brand-50/60"}>
                {n.task_id ? (
                  <Link href={`/tasks/${n.task_id}`} className="flex gap-3 px-4 py-3.5">{inner}</Link>
                ) : (
                  <div className="flex gap-3 px-4 py-3.5">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
