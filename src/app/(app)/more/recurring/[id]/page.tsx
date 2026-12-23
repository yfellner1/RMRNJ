import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { listRecurring } from "@/lib/data";
import { taskFormData } from "@/lib/form-data";
import { deleteRecurring, setRecurringActive } from "@/lib/actions";
import { ConfirmButton, SubmitButton } from "@/components/forms";
import { RecurringForm } from "@/components/recurring-form";
import { PageHeader } from "@/components/ui";

export default async function RecurringEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const rule = id === "new" ? undefined : (await listRecurring()).find((r) => r.id === Number(id));
  if (id !== "new" && !rule) notFound();
  const data = await taskFormData(rule?.property_id);
  return (
    <>
      <PageHeader title={rule ? "Repeating task" : "New repeating task"} back="/more/recurring" />
      <RecurringForm people={data.people} properties={data.properties} categories={data.categories} rule={rule} />
      {rule && (
        <div className="mt-8 space-y-3 border-t border-slate-200 pt-6">
          <form action={setRecurringActive.bind(null, rule.id, !rule.active)}>
            <SubmitButton className="btn w-full" pendingText="Working…">
              {rule.active ? "Pause (stop creating it each month)" : "Resume (create it each month again)"}
            </SubmitButton>
          </form>
          <ConfirmButton action={deleteRecurring.bind(null, rule.id)} message="Stop this repeating task for good? Tasks already created will stay." className="btn btn-danger w-full">
            Delete repeating task
          </ConfirmButton>
        </div>
      )}
    </>
  );
}
