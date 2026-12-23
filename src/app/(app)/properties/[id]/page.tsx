import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getProperty, listContacts, listPropertyAttachments, listTasks } from "@/lib/data";
import { addContact, deleteContact, renameProperty, setPropertyArchived } from "@/lib/actions";
import { today } from "@/lib/dates";
import { toItem } from "@/lib/task-item-data";
import { fileSize } from "@/lib/files";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { TaskItem } from "@/components/task-item";
import { Icon, PageHeader } from "@/components/ui";

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const id = Number((await params).id) || 0;
  const property = await getProperty(id);
  if (!property) notFound();
  const [open, done, contacts, files] = await Promise.all([
    listTasks({ done: false, propertyId: id }),
    listTasks({ done: true, propertyId: id, limit: 50 }),
    listContacts(id),
    listPropertyAttachments(id),
  ]);
  const t = today();
  const images = files.filter((a) => /^image\/(png|jpeg|gif|webp)$/.test(a.mime));
  const others = files.filter((a) => !images.includes(a));
  const summary = "flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 px-5 font-semibold text-slate-800 [&::-webkit-details-marker]:hidden";

  return (
    <>
      <PageHeader title="Property" back="/properties" />
      <div className="space-y-8">
        <section>
          <h2 className="text-2xl leading-snug font-bold break-words text-slate-900">{property.name}</h2>
          {property.town && <p className="mt-1 text-slate-600">{property.town}</p>}
          {property.archived && <p className="mt-2 text-sm font-semibold text-slate-500">This property is hidden.</p>}
          <Link href={`/tasks/new?property=${id}`} className="btn btn-primary mt-5 w-full">
            <Icon name="plus" /> Add a task for this property
          </Link>
        </section>

        <section>
          <h3 className="section-title mb-3 px-1">{contacts.length === 1 ? "Owner" : "Owners"}</h3>
          {contacts.length > 0 && (
            <ul className="card mb-3 divide-y divide-slate-100">
              {contacts.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 pr-2 pl-4">
                  <span className="min-w-0 flex-1 font-semibold break-words text-slate-900">{c.name}</span>
                  {c.phone && (
                    <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="btn btn-sm">
                      <Icon name="phone" size={16} /> {c.phone}
                    </a>
                  )}
                  <ConfirmButton action={deleteContact.bind(null, c.id)} message={`Remove ${c.name} from this property?`} className="btn btn-sm border-0 px-2">
                    <Icon name="x" size={18} /><span className="sr-only">Remove {c.name}</span>
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
          <details className="card">
            <summary className={summary}><Icon name="plus" /> Add an owner</summary>
            <ActionForm action={addContact.bind(null, id)} className="space-y-4 border-t border-slate-100 p-4">
              <div>
                <label className="label" htmlFor="owner-name">Name</label>
                <input id="owner-name" name="name" className="input" maxLength={120} required />
              </div>
              <div>
                <label className="label" htmlFor="owner-phone">Phone <span className="font-normal text-slate-500">(optional)</span></label>
                <input id="owner-phone" name="phone" type="tel" className="input" maxLength={40} />
              </div>
              <SubmitButton className="btn btn-primary w-full">Add owner</SubmitButton>
            </ActionForm>
          </details>
        </section>

        <section>
          <h3 className="section-title mb-3 px-1">Open tasks · {open.length}</h3>
          {open.length === 0 ? (
            <div className="card px-6 py-8 text-center text-slate-600">No open tasks for this property.</div>
          ) : (
            <ul className="card divide-y divide-slate-100 overflow-hidden">
              {open.map((r) => <TaskItem key={r.id} task={toItem(r, t)} showAssignee />)}
            </ul>
          )}
        </section>

        {done.length > 0 && (
          <section>
            <h3 className="section-title mb-3 px-1">Completed · {done.length}{done.length === 50 ? "+" : ""}</h3>
            <ul className="card divide-y divide-slate-100 overflow-hidden">
              {done.map((r) => <TaskItem key={r.id} task={toItem(r, t)} showAssignee />)}
            </ul>
          </section>
        )}

        {files.length > 0 && (
          <section>
            <h3 className="section-title mb-3 px-1">Photos &amp; files · {files.length}</h3>
            {images.length > 0 && (
              <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {images.map((a) => (
                  <li key={a.id}>
                    <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener noreferrer" title={a.task_title}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/attachments/${a.id}`} alt={`${a.filename} — ${a.task_title}`} loading="lazy" className="aspect-square w-full rounded-xl border border-slate-200 object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {others.length > 0 && (
              <ul className="card divide-y divide-slate-100">
                {others.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                    <Icon name="clip" size={18} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1">
                      <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener noreferrer" className="block truncate font-semibold text-brand-800 underline underline-offset-2">
                        {a.filename}
                      </a>
                      <span className="block truncate text-sm text-slate-500">
                        {fileSize(a.size)} · from <Link href={`/tasks/${a.task_id}`} className="underline underline-offset-2">{a.task_title}</Link>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <details className="card">
          <summary className={summary}>Rename or hide this property</summary>
          <div className="space-y-4 border-t border-slate-100 p-4">
            <ActionForm action={renameProperty.bind(null, id)} resetOnOk={false}>
              <label className="label" htmlFor="prop-name">Name</label>
              <div className="flex gap-2">
                <input id="prop-name" name="name" defaultValue={property.name} className="input" required />
                <SubmitButton className="btn">Save</SubmitButton>
              </div>
            </ActionForm>
            <form action={setPropertyArchived.bind(null, id, !property.archived)}>
              <SubmitButton className="btn btn-sm" pendingText="Working…">
                {property.archived ? "Bring this property back" : "Hide this property (no longer managed)"}
              </SubmitButton>
            </form>
          </div>
        </details>
      </div>
    </>
  );
}
