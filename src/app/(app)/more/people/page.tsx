import { requireAdmin, listUsers } from "@/lib/auth";
import { addUser, resetPassword, setUserActive, setUserAccess } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Avatar, Icon, PageHeader } from "@/components/ui";

const ACCESS = [
  { value: "member", label: "Everything" },
  { value: "limited", label: "Only tasks assigned to them" },
  { value: "admin", label: "Everything, and manage people (administrator)" },
];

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
                    {u.username}{u.role === "admin" ? " · administrator" : u.role === "limited" ? " · own tasks only" : ""}{u.active ? "" : " · turned off"}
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
                  <ActionForm action={setUserAccess.bind(null, u.id)} resetOnOk={false}>
                    <label className="label" htmlFor={`access-${u.id}`}>What {u.name} can see</label>
                    <div className="flex gap-2">
                      <select id={`access-${u.id}`} name="access" defaultValue={u.role} className="input">
                        {ACCESS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                      </select>
                      <SubmitButton className="btn">Save</SubmitButton>
                    </div>
                  </ActionForm>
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
        <div>
          <label className="label" htmlFor="access">What they can see</label>
          <select id="access" name="access" defaultValue="member" className="input">
            {ACCESS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </div>
        <SubmitButton className="btn btn-primary w-full">Add person</SubmitButton>
      </ActionForm>
    </>
  );
}
