import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { listProperties } from "@/lib/data";
import { addProperties, importOwners } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon, PageHeader } from "@/components/ui";

export default async function PropertiesPage() {
  await requireStaff();
  const all = await listProperties(true);
  const active = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);
  const summary = "flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 px-5 font-semibold text-brand-800 [&::-webkit-details-marker]:hidden";
  return (
    <>
      <PageHeader title="Properties" />

      <details className="card mb-6">
        <summary className={summary}><Icon name="plus" /> Add a property</summary>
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
        <ul className="card divide-y divide-slate-100 overflow-hidden">
          {active.map((p) => (
            <li key={p.id}>
              <Link href={`/properties/${p.id}`} className="flex items-center gap-3 px-4 py-3.5">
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
              </Link>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <section className="mt-8">
          <h2 className="section-title mb-2 px-1">Hidden properties</h2>
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {archived.map((p) => (
              <li key={p.id}>
                <Link href={`/properties/${p.id}`} className="flex items-center gap-3 px-4 py-3.5 text-slate-500">
                  <span className="min-w-0 flex-1 break-words">{p.name}</span>
                  <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="card mt-8">
        <summary className={`${summary} text-slate-700`}>Add owners from a list</summary>
        <ActionForm action={importOwners} className="border-t border-slate-100 p-4">
          <label className="label" htmlFor="rows">Paste the list here</label>
          <textarea
            id="rows" name="rows" rows={6} className="input font-mono text-sm"
            placeholder={"Property | Owner name | Phone\n25 Main Street | Jane Smith | (555) 123-4567"} required
          />
          <p className="mt-2 mb-4 text-sm text-slate-500">
            One property per line. For a second owner, add another name and phone on the same line.
            Owners already saved for a listed property are replaced.
          </p>
          <SubmitButton className="btn btn-primary w-full">Save owners</SubmitButton>
        </ActionForm>
      </details>
    </>
  );
}
