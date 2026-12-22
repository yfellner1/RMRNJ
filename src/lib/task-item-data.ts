import type { TaskRow } from "./data";
import type { TaskItemData } from "@/components/task-item";
import { dueLabel, dateTimeLabel } from "./dates";

/** Shape a database row for the task list. */
export function toItem(r: TaskRow, t: string): TaskItemData {
  return {
    id: r.id,
    title: r.title,
    done: r.done,
    urgent: r.urgent,
    dueLabel: r.due_date ? dueLabel(r.due_date, t) : null,
    overdue: !r.done && !!r.due_date && r.due_date < t,
    property: r.property_name,
    assignee: r.assignee_name,
    assigneeColor: r.assignee_color,
    comments: r.comment_count,
    attachments: r.attachment_count,
    repeats: !!r.recurring_id,
    category: r.category_name,
    categoryColor: r.category_color,
    checkDone: r.check_done,
    checkTotal: r.check_total,
    doneNote: r.done && r.completed_at
      ? `Done ${dateTimeLabel(r.completed_at)}${r.completer_name ? ` by ${r.completer_name}` : ""}`
      : undefined,
  };
}
