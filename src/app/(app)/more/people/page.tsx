import { requireAdmin, listUsers } from "@/lib/auth";
import { addUser, resetPassword, setUserActive, setUserAdmin } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Avatar, Icon, PageHeader } from "@/components/ui";

export default async function PeoplePage() {
  const me = await requireAdmin();
  const users = await listUsers(true);
  return (
    <>
      <PageHeader title="People" back="/more" />
      <ul className="card mb-6 divide-y divide-slate-100">
        {users.map((u) => (
          <li key={u.id}>
            <details>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                <Avatar name={u.name} color={u.active ? u.color : "#cbd5e1"} size={36} />
                <span className="min-w-0 flex-1">
                  <span className={`block font-semibold ${u.active ? "text-slate-900" : "text-slate-400"}`}>
                    {u.name}{u.id === me.id ? " (you)" : ""}
                  </span>
                  <span className="block text-sm text-slate-500">
                    {u.username}{u.role === "admin" ? " · administrator" : ""}{u.active ? "" : " · turned off"}
                  </span>
                </span>
                <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
              </summary>
              <div className="space-y-4 bg-slate-50 p-4">
                <ActionForm action={resetPassword.bind(null, u.id)}>
                  <label className="label" htmlFor={`pw-${u.id}`}>Set a new password for {u.name}</label>
                  <div className="flex gap-2">
                    <input id={`pw-${u.id}`} name="password" className="input" minLength={6} autoComplete="off" autoCapitalize="none" required />
                    <SubmitButton className="btn">Save</SubmitButton>
                  </div>
                </ActionForm>
                {u.id !== me.id && u.active && (
                  <form action={setUserAdmin.bind(null, u.id, u.role !== "admin")}>
                    <SubmitButton className="btn btn-sm" pendingText="Working…">
                      {u.role === "admin" ? "Remove administrator rights" : "Make administrator"}
                    </SubmitButton>
                    <p className="mt-2 text-sm text-slate-500">Administrators can add people and reset passwords.</p>
                  </form>
                )}
                {u.id !== me.id && (
                  <form action={setUserActive.bind(null, u.id, !u.active)}>
                    <SubmitButton className="btn btn-sm" pendingText="Working…">
                      {u.active ? "Turn off this sign-in" : "Turn this sign-in back on"}
                    </SubmitButton>
                  </form>
                )}
              </div>
            </details>
          </li>
        ))}
      </ul>

      <h2 className="section-title mb-3 px-1">Add a person</h2>
      <ActionForm action={addUser} className="card space-y-4 p-5">
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" name="name" className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="username">Username</label>
          <input id="username" name="username" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" className="input" minLength={6} autoComplete="off" autoCapitalize="none" required />
        </div>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="admin" className="h-5 w-5 accent-brand-700" />
          <span>Administrator (can add people and reset passwords)</span>
        </label>
        <SubmitButton className="btn btn-primary w-full">Add person</SubmitButton>
      </ActionForm>
    </>
  );
}
