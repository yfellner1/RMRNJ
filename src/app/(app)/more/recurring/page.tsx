import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { listRecurring } from "@/lib/data";
import { Icon, PageHeader } from "@/components/ui";

const ordinal = (n: number) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th");

export default async function RecurringPage() {
  await requireStaff();
  const rules = await listRecurring();
  return (
    <>
      <PageHeader title="Repeating tasks" back="/more" />
      <p className="mb-5 text-slate-600">These tasks are created automatically every month.</p>
      {rules.length > 0 && (
        <ul className="card mb-6 divide-y divide-slate-100">
          {rules.map((r) => (
            <li key={r.id}>
              <Link href={`/more/recurring/${r.id}`} className="flex items-center gap-3 px-4 py-3.5">
                <Icon name="repeat" className={`shrink-0 ${r.active ? "text-brand-700" : "text-slate-300"}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block font-semibold break-words ${r.active ? "text-slate-900" : "text-slate-400"}`}>{r.title}</span>
                  <span className="block text-sm text-slate-500">
                    Due the {ordinal(r.day_of_month)} of every month · {r.assignee_name ?? "No one yet"}
                    {r.active ? "" : " · paused"}
                  </span>
                </span>
                <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/more/recurring/new" className="btn btn-primary w-full"><Icon name="plus" /> Add a repeating task</Link>
    </>
  );
}
