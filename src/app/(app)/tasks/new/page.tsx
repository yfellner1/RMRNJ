import { requireStaff } from "@/lib/auth";
import { taskFormData } from "@/lib/form-data";
import { TaskForm } from "@/components/task-form";
import { PageHeader } from "@/components/ui";

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ property?: string }> }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const data = await taskFormData();
  return (
    <>
      <PageHeader title="New task" back="/" />
      <TaskForm {...data} meId={me.id} defaultPropertyId={Number(sp.property) || undefined} />
    </>
  );
}
