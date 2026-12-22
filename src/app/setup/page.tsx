import { redirect } from "next/navigation";
import { userCount } from "@/lib/auth";
import { setupAction } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";

export const dynamic = "force-dynamic";

const ROWS = [
  { heading: "You (administrator)", name: "", username: "", hint: "You can add people and reset passwords." },
  { heading: "Client", name: "Michael", username: "michael", hint: "" },
  { heading: "Account manager", name: "Mayra", username: "mayra", hint: "The monthly landlord statements task will be assigned to this person." },
];

export default async function SetupPage() {
  if ((await userCount()) > 0) redirect("/login");
  return (
    <main className="mx-auto max-w-lg px-6 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Set up Reliable Tasks</h1>
      <p className="mt-2 mb-8 text-slate-600">
        Create a sign-in for each person. You can change these or add more people later.
      </p>
      <ActionForm action={setupAction} resetOnOk={false} className="space-y-6">
        {process.env.SETUP_CODE && (
          <div>
            <label className="label" htmlFor="code">Setup code</label>
            <input id="code" name="code" className="input" required autoComplete="off" />
          </div>
        )}
        {ROWS.map((r, i) => (
          <fieldset key={i} className="card space-y-4 p-5">
            <legend className="px-1 text-sm font-bold text-slate-900">{r.heading}</legend>
            <div>
              <label className="label" htmlFor={`name_${i}`}>Name</label>
              <input id={`name_${i}`} name={`name_${i}`} className="input" defaultValue={r.name} required />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor={`username_${i}`}>Username</label>
                <input
                  id={`username_${i}`} name={`username_${i}`} className="input" defaultValue={r.username}
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" required
                />
              </div>
              <div>
                <label className="label" htmlFor={`password_${i}`}>Password</label>
                <input
                  id={`password_${i}`} name={`password_${i}`} className="input" minLength={6}
                  autoComplete="new-password" autoCapitalize="none" required
                />
              </div>
            </div>
            {r.hint && <p className="text-sm text-slate-500">{r.hint}</p>}
          </fieldset>
        ))}
        <SubmitButton className="btn btn-primary w-full" pendingText="Setting up…">Finish setup</SubmitButton>
      </ActionForm>
    </main>
  );
}
