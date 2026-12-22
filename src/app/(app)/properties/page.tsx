import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listProperties } from "@/lib/data";
import { addProperties, renameProperty, setPropertyArchived } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon, PageHeader } from "@/components/ui";

export default async function PropertiesPage() {
  await requireUser();
  const all = await listProperties(true);
  const active = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);
  return (
    <>
      <PageHeader title="Properties" />

      <details className="card mb-6">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 px-5 font-semibold text-brand-800 [&::-webkit-details-marker]:hidden">
          <Icon name="plus" /> Add a property
        </summary>
        <ActionForm action={addProperties} className="border-t border-slate-100 p-4">
          <label className="label" htmlFor="names">Property name or address</label>
          <textarea id="names" name="names" rows={2} className="input" placeholder="e.g. 25 Main Street" required />
          <p className="mt-2 mb-4 text-sm text-slate-500">To add several at once, put each one on its own line.</p>
          <SubmitButton className="btn btn-primary w-full">Add</SubmitButton>
        </ActionForm>
      </details>

      {active.length === 0 ? (
        <div className="card px-6 py-12 text-center text-slate-600">No properties yet. Add your first one above.</div>
      ) : (
        <ul className="card divide-y divide-slate-100">
          {active.map((p) => (
            <li key={p.id}>
              <details>
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                  <Icon name="home" className="shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words text-slate-900">{p.name}</span>
                    {p.town && <span className="block text-sm text-slate-500">{p.town}</span>}
                  </span>
                  {p.open_count > 0 && (
                    <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-sm font-bold text-brand-800">
                      {p.open_count} open
                    </span>
                  )}
                  <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
                </summary>
                <div className="space-y-4 bg-slate-50 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Link href={`/?view=all&property=${p.id}`} className="btn">See its tasks</Link>
                    <Link href={`/tasks/new?property=${p.id}`} className="btn btn-primary"><Icon name="plus" /> Add task here</Link>
                  </div>
                  <ActionForm action={renameProperty.bind(null, p.id)} resetOnOk={false}>
                    <label className="label" htmlFor={`name-${p.id}`}>Change name</label>
                    <div className="flex gap-2">
                      <input id={`name-${p.id}`} name="name" defaultValue={p.name} className="input" required />
                      <SubmitButton className="btn">Save</SubmitButton>
                    </div>
                  </ActionForm>
                  <form action={setPropertyArchived.bind(null, p.id, true)}>
                    <SubmitButton className="btn btn-sm" pendingText="Working…">Hide this property (no longer managed)</SubmitButton>
                  </form>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <section className="mt-8">
          <h2 className="section-title mb-2 px-1">Hidden properties</h2>
          <ul className="card divide-y divide-slate-100">
            {archived.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2 pr-2 pl-4">
                <span className="min-w-0 flex-1 break-words text-slate-500">{p.name}</span>
                <form action={setPropertyArchived.bind(null, p.id, false)}>
                  <SubmitButton className="btn btn-sm" pendingText="…">Bring back</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
