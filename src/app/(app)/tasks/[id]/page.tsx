import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, listUsers } from "@/lib/auth";
import { q } from "@/lib/db";
import { getTask, listActivity, listAttachments, listChecklist, listComments, listContacts, listReminders } from "@/lib/data";
import { addChecklistItems, addReminder, deleteAttachment, deleteChecklistItem, deleteComment, deleteReminder, deleteTask } from "@/lib/actions";
import { today, dueLabel, longDate, dateTimeLabel, timeAgo, addDays } from "@/lib/dates";
import { handle, splitMentions } from "@/lib/mentions";
import { fileSize } from "@/lib/files";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { ChecklistRow, CommentBox, CompleteButton, Uploader, UrgentToggle } from "@/components/task-detail";
import { Avatar, Icon, PageHeader } from "@/components/ui";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const id = Number((await params).id) || 0;
  const task = await getTask(id);
  const limited = me.role === "limited";
  // People limited to their own tasks cannot open anyone else’s.
  if (!task || (limited && task.assignee_id !== me.id)) notFound();
  const [attachments, comments, reminders, users, checklist, activity, contacts] = await Promise.all([
    listAttachments(id), listComments(id), listReminders(id), listUsers(true),
    listChecklist(id), listActivity(id), task.property_id && !limited ? listContacts(task.property_id) : [],
    q("update notifications set read_at = now() where user_id = $1 and task_id = $2 and read_at is null", [me.id, id]),
  ]);
  const active = users.filter((u) => u.active);
  const t = today();
  const overdue = !task.done && !!task.due_date && task.due_date < t;
  const images = attachments.filter((a) => /^image\/(png|jpeg|gif|webp)$/.test(a.mime));
  const others = attachments.filter((a) => !images.includes(a));
  const defaultWhen = `${task.due_date && task.due_date > t ? task.due_date : addDays(t, 1)}T09:00`;
  let linkHost = "";
  try {
    if (task.link_url) linkHost = new URL(task.link_url).host;
  } catch {}

  return (
    <>
      <PageHeader
        title="Task"
        back="/"
        action={limited ? undefined : <Link href={`/tasks/${id}/edit`} className="btn btn-sm">Edit</Link>}
      />

      <div className="space-y-8">
        <section>
          {task.done && (
            <p className="mb-3 inline-flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-800">
              <Icon name="check" size={16} /> Done
              {task.completed_at ? ` ${dateTimeLabel(task.completed_at)}` : ""}
              {task.completer_name ? ` by ${task.completer_name}` : ""}
            </p>
          )}
          <h2 className={`text-2xl leading-snug font-bold break-words ${task.done ? "text-slate-500 line-through" : "text-slate-900"}`}>
            {task.title}
          </h2>
          {task.description && (
            <p className="mt-3 break-words whitespace-pre-wrap text-slate-700">{task.description}</p>
          )}
          {task.link_url && (
            <a href={task.link_url} target="_blank" rel="noopener noreferrer" className="btn mt-5 w-full justify-start border-brand-700 text-brand-800">
              <Icon name="link" /> <span className="truncate">Open {linkHost || "link"}</span>
            </a>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <CompleteButton id={id} done={task.done} />
            {!task.done && !limited && <UrgentToggle id={id} urgent={task.urgent} />}
          </div>
        </section>

        <dl className="card divide-y divide-slate-100">
          <Row label="Assigned to">
            <span className="inline-flex items-center gap-2">
              <Avatar name={task.assignee_name} color={task.assignee_color} size={26} />
              {task.assignee_name ?? "No one yet"}
            </span>
          </Row>
          <Row label="Due">
            {task.due_date ? (
              <span className={overdue ? "font-semibold text-red-700" : ""}>
                {longDate(task.due_date)}
                {overdue ? " (overdue)" : dueLabel(task.due_date, t).match(/^(Today|Tomorrow)$/) ? ` (${dueLabel(task.due_date, t).toLowerCase()})` : ""}
              </span>
            ) : "No due date"}
          </Row>
          <Row label="Property">
            {task.property_id && limited ? task.property_name : task.property_id ? (
              <Link href={`/properties/${task.property_id}`} className="font-semibold text-brand-800 underline underline-offset-2">
                {task.property_name}
              </Link>
            ) : "None"}
          </Row>
          {contacts.length > 0 && (
            <Row label={contacts.length === 1 ? "Owner" : "Owners"}>
              <ul className="space-y-2">
                {contacts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{c.name}</span>
                    {c.phone && (
                      <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="btn btn-sm">
                        <Icon name="phone" size={16} /> {c.phone}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </Row>
          )}
          {task.category_name && (
            <Row label="Category">
              <span className="inline-flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: task.category_color ?? "#94a3b8" }} />
                {task.category_name}
              </span>
            </Row>
          )}
          {task.recurring_id && <Row label="Repeats">Every month</Row>}
          <Row label="Created">
            {task.creator_name ? `${task.creator_name}, ` : ""}{dateTimeLabel(task.created_at)}
          </Row>
        </dl>

        <section>
          <h3 className="section-title mb-3 px-1">
            Checklist{checklist.length > 0 ? ` · ${checklist.filter((c) => c.done).length} of ${checklist.length} done` : ""}
          </h3>
          {checklist.length > 0 && (
            <ul className="card mb-3 divide-y divide-slate-100">
              {checklist.map((c) => (
                <li key={c.id} className="flex items-center pr-2">
                  <ChecklistRow id={c.id} text={c.text} done={c.done} />
                  <form action={deleteChecklistItem.bind(null, c.id)}>
                    <SubmitButton className="btn btn-sm border-0 px-2" pendingText="…">
                      <Icon name="x" size={18} /><span className="sr-only">Remove step “{c.text}”</span>
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addChecklistItems.bind(null, id)} className="flex flex-wrap gap-2">
            <label htmlFor="step" className="sr-only">Add a step</label>
            <input id="step" name="text" className="input min-w-0 flex-1" placeholder="Add a step…" maxLength={300} required />
            <SubmitButton className="btn" pendingText="Adding…">Add</SubmitButton>
          </ActionForm>
        </section>

        <section>
          <h3 className="section-title mb-3 px-1">Photos &amp; files</h3>
          {images.length > 0 && (
            <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {images.map((a) => (
                <li key={a.id} className="relative">
                  <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/attachments/${a.id}`} alt={a.filename} loading="lazy" className="aspect-square w-full rounded-xl border border-slate-200 object-cover" />
                  </a>
                  <div className="absolute top-1 right-1">
                    <ConfirmButton action={deleteAttachment.bind(null, a.id)} message={`Remove “${a.filename}”?`} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white">
                      <Icon name="x" size={16} /><span className="sr-only">Remove {a.filename}</span>
                    </ConfirmButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <ul className="card mb-3 divide-y divide-slate-100">
              {others.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2 pr-2 pl-4">
                  <Icon name="clip" size={18} className="shrink-0 text-slate-400" />
                  <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 py-2">
                    <span className="block truncate font-semibold text-brand-800 underline underline-offset-2">{a.filename}</span>
                    <span className="text-sm text-slate-500">{fileSize(a.size)}{a.user_name ? ` · ${a.user_name}` : ""}</span>
                  </a>
                  <ConfirmButton action={deleteAttachment.bind(null, a.id)} message={`Remove “${a.filename}”?`} className="btn btn-sm border-0 px-2">
                    <Icon name="x" size={18} /><span className="sr-only">Remove {a.filename}</span>
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
          <Uploader taskId={id} />
        </section>

        <section>
          <h3 className="section-title mb-3 px-1">Reminders</h3>
          {reminders.length > 0 && (
            <ul className="card mb-3 divide-y divide-slate-100">
              {reminders.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2 pr-2 pl-4">
                  <Icon name="clock" size={18} className="shrink-0 text-slate-400" />
                  <span className={`min-w-0 flex-1 py-2 ${r.sent_at ? "text-slate-400" : ""}`}>
                    {dateTimeLabel(r.remind_at)} · {r.user_id === me.id ? "you" : r.user_name}
                    {r.sent_at ? " · sent" : ""}
                  </span>
                  <form action={deleteReminder.bind(null, r.id)}>
                    <SubmitButton className="btn btn-sm border-0 px-2" pendingText="…">
                      <Icon name="x" size={18} /><span className="sr-only">Remove reminder</span>
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <details className="card group">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 px-5 font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
              <Icon name="clock" /> Add a reminder
            </summary>
            <ActionForm action={addReminder.bind(null, id)} className="space-y-4 border-t border-slate-100 p-4">
              <div>
                <label className="label" htmlFor="when">When?</label>
                <input id="when" name="when" type="datetime-local" className="input" defaultValue={defaultWhen} required />
              </div>
              {!limited && (<div>
                <label className="label" htmlFor="remind_user">Remind who?</label>
                <select id="remind_user" name="user_id" className="input" defaultValue={me.id}>
                  {active.map((u) => (
                    <option key={u.id} value={u.id}>{u.id === me.id ? `Me (${u.name})` : u.name}</option>
                  ))}
                </select>
              </div>)}
              <SubmitButton className="btn btn-primary w-full">Set reminder</SubmitButton>
            </ActionForm>
          </details>
        </section>

        <section>
          <h3 className="section-title mb-3 px-1">Comments</h3>
          {comments.length > 0 && (
            <ul className="mb-4 space-y-3">
              {comments.map((c) => (
                <li key={c.id} className="card flex gap-3 p-4">
                  <Avatar name={c.user_name} color={c.user_color} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-bold text-slate-900">{c.user_name ?? "Someone"}</span>
                      <span className="text-sm text-slate-500">{timeAgo(c.created_at)}</span>
                    </div>
                    <p className="mt-1 break-words whitespace-pre-wrap text-slate-800">
                      {splitMentions(c.body, users).map((part, i) =>
                        part.mention ? (
                          <span key={i} className="rounded bg-brand-100 px-1 font-semibold text-brand-900">{part.text}</span>
                        ) : (
                          <span key={i}>{part.text}</span>
                        ),
                      )}
                    </p>
                    {(c.user_id === me.id || me.role === "admin") && (
                      <div className="mt-2">
                        <ConfirmButton action={deleteComment.bind(null, c.id)} message="Delete this comment?" className="cursor-pointer text-sm font-semibold text-slate-500 underline underline-offset-2">
                          Delete
                        </ConfirmButton>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <CommentBox
            taskId={id}
            handles={active.filter((u) => u.id !== me.id).map((u) => ({ name: u.name, handle: handle(u, active) }))}
          />
        </section>

        {activity.length > 0 && (
          <details className="card">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 px-5 font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
              <Icon name="clock" /> History ({activity.length})
            </summary>
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {activity.map((a) => (
                <li key={a.id} className="px-4 py-3">
                  <span className="break-words text-slate-800">
                    {a.user_name ? <strong>{a.user_name}</strong> : null} {a.text}
                  </span>
                  <span className="block text-sm text-slate-500">{dateTimeLabel(a.created_at)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {!limited && (
        <div className="pt-2">
          <ConfirmButton action={deleteTask.bind(null, id)} message="Delete this task for everyone? This cannot be undone." className="btn btn-danger w-full">
            Delete task
          </ConfirmButton>
        </div>
        )}
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      <dt className="w-28 shrink-0 text-sm font-semibold text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-slate-900">{children}</dd>
    </div>
  );
}
