import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getTask } from "@/lib/data";
import { taskFormData } from "@/lib/form-data";
import { TaskForm } from "@/components/task-form";
import { PageHeader } from "@/components/ui";

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const task = await getTask(Number((await params).id) || 0);
  if (!task) notFound();
  const data = await taskFormData(task.property_id);
  return (
    <>
      <PageHeader title="Edit task" back={`/tasks/${task.id}`} />
      <TaskForm
        {...data}
        meId={me.id}
        task={{
          id: task.id, title: task.title, description: task.description, link_url: task.link_url,
          assignee_id: task.assignee_id, property_id: task.property_id, category_id: task.category_id, due_date: task.due_date, urgent: task.urgent,
        }}
      />
    </>
  );
}
