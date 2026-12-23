import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listTasks, listProperties, listCategories, type TaskRow } from "@/lib/data";
import { toItem } from "@/lib/task-item-data";
import { today, addDays } from "@/lib/dates";
import { TaskItem } from "@/components/task-item";
import { FilterSelect } from "@/components/property-filter";
import { Icon } from "@/components/ui";

type Search = { view?: string; property?: string; category?: string; q?: string };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const limited = me.role === "limited";
  const view = sp.view === "done" || (sp.view === "all" && !limited) ? sp.view : "mine";
  const propertyId = Number(sp.property) || undefined;
  const categoryId = Number(sp.category) || undefined;
  const search = (sp.q ?? "").trim() || undefined;
  const t = today();

  const [tasks, properties, categories] = await Promise.all([
    listTasks({
      done: view === "done",
      assigneeId: view === "mine" || limited ? me.id : undefined,
      propertyId: limited ? undefined : propertyId,
      categoryId: limited ? undefined : categoryId,
      search,
    }),
    listProperties(true),
    listCategories(),
  ]);

  const urgentFirst = (a: TaskRow, b: TaskRow) => Number(b.urgent) - Number(a.urgent);
  const tomorrow = addDays(t, 1);
  const groups =
    view === "done"
      ? [{ title: "Completed", tone: "", rows: tasks }]
      : [
          { title: "Overdue", tone: "text-red-700", rows: tasks.filter((r) => r.due_date && r.due_date < t).sort(urgentFirst) },
          { title: "Today", tone: "", rows: tasks.filter((r) => r.due_date === t).sort(urgentFirst) },
          { title: "Tomorrow", tone: "", rows: tasks.filter((r) => r.due_date === tomorrow).sort(urgentFirst) },
          { title: "Coming up", tone: "", rows: tasks.filter((r) => r.due_date && r.due_date > tomorrow) },
          { title: "No due date", tone: "", rows: tasks.filter((r) => !r.due_date).sort(urgentFirst) },
        ].filter((g) => g.rows.length);

  const keep: Record<string, string> = { view };
  if (search) keep.q = search;
  if (propertyId) keep.property = String(propertyId);
  if (categoryId) keep.category = String(categoryId);
  const tabHref = (v: string) => {
    const p = new URLSearchParams({ view: v });
    if (propertyId) p.set("property", String(propertyId));
    if (categoryId) p.set("category", String(categoryId));
    if (search) p.set("q", search);
    return `/?${p.toString()}`;
  };
  const tabs = [
    { v: "mine", label: "My tasks" },
    { v: "all", label: "Everyone" },
    { v: "done", label: "Done" },
  ].filter((x) => !limited || x.v !== "all");
  const filtered = !!propertyId || !!categoryId || !!search;
  const urgentCount = view === "done" ? 0 : tasks.filter((r) => r.urgent).length;

  return (
    <>
      <header className="mb-5 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {view === "mine" ? `Hi ${me.name.split(" ")[0]}` : view === "all" ? "Everyone’s tasks" : "Completed tasks"}
          </h1>
          <p className="mt-0.5 text-slate-600">
            {view === "done"
              ? "The most recently finished tasks."
              : tasks.length === 0
                ? "Nothing open right now."
                : `${tasks.length} open task${tasks.length === 1 ? "" : "s"}${urgentCount ? ` · ${urgentCount} urgent` : ""}`}
          </p>
        </div>
        {!limited && <Link href="/tasks/new" className="btn btn-primary hidden md:inline-flex">
          <Icon name="plus" /> Add task
        </Link>}
      </header>

      <div role="tablist" aria-label="Which tasks to show" className="mb-4 grid grid-cols-3 rounded-xl bg-slate-200/70 p-1">
        {tabs.map((tab) => (
          <Link
            key={tab.v}
            href={tabHref(tab.v)}
            role="tab"
            aria-selected={view === tab.v}
            className={`flex min-h-11 items-center justify-center rounded-lg text-[0.95rem] font-semibold ${
              view === tab.v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {!limited && <div className="mb-3 grid grid-cols-2 gap-3">
        <FilterSelect
          param="property" label="Show tasks for property" allLabel="All properties"
          options={properties} value={propertyId ? String(propertyId) : ""} params={keep}
        />
        <FilterSelect
          param="category" label="Show tasks in category" allLabel="All categories"
          options={categories} value={categoryId ? String(categoryId) : ""} params={keep}
        />
      </div>}
      <form action="/" role="search" className="mb-4">
        <input type="hidden" name="view" value={view} />
        {propertyId && <input type="hidden" name="property" value={propertyId} />}
        {categoryId && <input type="hidden" name="category" value={categoryId} />}
        <input
          type="search" name="q" defaultValue={search ?? ""} placeholder="Search tasks"
          aria-label="Search tasks" className="input" enterKeyHint="search"
        />
      </form>
      {view !== "done" && tasks.length > 0 && (
        <p className="mb-5 px-1 text-sm text-slate-500">Tap the circle next to a task to mark it done.</p>
      )}

      {groups.length === 0 || tasks.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <p className="text-lg font-semibold text-slate-900">
            {filtered ? "No tasks match." : view === "done" ? "Nothing completed yet." : "You’re all caught up."}
          </p>
          <p className="mt-1 text-slate-600">
            {filtered ? "Try a different property, category or search." : limited ? "New tasks given to you will show up here." : "Tap “Add task” to create a new one."}
          </p>
          {filtered && (
            <Link href={`/?view=${view}`} className="btn mt-5">Clear filters</Link>
          )}
        </div>
      ) : (
        <div className="space-y-7">
          {groups.map((g) => (
            <section key={g.title}>
              <h2 className={`section-title mb-2 px-1 ${g.tone}`}>
                {g.title} <span className="font-semibold opacity-70">· {g.rows.length}</span>
              </h2>
              <ul className="card divide-y divide-slate-100 overflow-hidden">
                {g.rows.map((r) => (
                  <TaskItem key={r.id} task={toItem(r, t)} showAssignee={view !== "mine"} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Phone: big add button above the bottom bar */}
      {!limited && (<Link
        href={propertyId ? `/tasks/new?property=${propertyId}` : "/tasks/new"}
        className="btn btn-primary fixed right-4 z-20 h-14 rounded-full px-6 shadow-lg shadow-brand-900/25 md:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 5rem)" }}
      >
        <Icon name="plus" size={22} /> Add task
      </Link>)}
    </>
  );
}
