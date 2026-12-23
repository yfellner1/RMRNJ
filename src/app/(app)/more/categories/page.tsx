import { requireStaff } from "@/lib/auth";
import { listCategories } from "@/lib/data";
import { addCategory, deleteCategory, renameCategory } from "@/lib/actions";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { Icon, PageHeader } from "@/components/ui";

export default async function CategoriesPage() {
  await requireStaff();
  const categories = await listCategories();
  return (
    <>
      <PageHeader title="Categories" back="/more" />
      <p className="mb-5 text-slate-600">Categories group tasks by type, so the list can be filtered.</p>
      {categories.length > 0 && (
        <ul className="card mb-6 divide-y divide-slate-100">
          {categories.map((c) => (
            <li key={c.id}>
              <details>
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: c.color }} />
                  <span className="min-w-0 flex-1 font-semibold break-words text-slate-900">{c.name}</span>
                  <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
                </summary>
                <div className="space-y-4 bg-slate-50 p-4">
                  <ActionForm action={renameCategory.bind(null, c.id)} resetOnOk={false}>
                    <label className="label" htmlFor={`cat-${c.id}`}>Change name</label>
                    <div className="flex gap-2">
                      <input id={`cat-${c.id}`} name="name" defaultValue={c.name} className="input" maxLength={40} required />
                      <SubmitButton className="btn">Save</SubmitButton>
                    </div>
                  </ActionForm>
                  <ConfirmButton
                    action={deleteCategory.bind(null, c.id)}
                    message={`Delete the category “${c.name}”? Tasks in it are kept, just without a category.`}
                    className="btn btn-sm btn-danger"
                  >
                    Delete category
                  </ConfirmButton>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <h2 className="section-title mb-3 px-1">Add a category</h2>
      <ActionForm action={addCategory} className="card p-5">
        <label className="label" htmlFor="name">Name</label>
        <div className="flex gap-2">
          <input id="name" name="name" className="input" maxLength={40} placeholder="e.g. Inspections" required />
          <SubmitButton className="btn btn-primary">Add</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
