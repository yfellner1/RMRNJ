"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createTask, updateTask, uploadAttachment } from "@/lib/actions";
import { prepareFile, fileSize, MAX_UPLOAD } from "@/lib/files";
import { Avatar, Icon } from "./ui";

export type FormPerson = { id: number; name: string; color: string };
export type FormProperty = { id: number; name: string; town: string | null };
export type FormTask = {
  id: number;
  title: string;
  description: string;
  link_url: string | null;
  assignee_id: number | null;
  property_id: number | null;
  due_date: string | null;
  urgent: boolean;
};

/** Shared fields used by both the task form and the repeating-task form. */
export function TaskFields({
  people,
  properties,
  initial,
  autoFocus,
}: {
  people: FormPerson[];
  properties: FormProperty[];
  initial: { title: string; description: string; link_url: string; assignee_id: number | null; property_id: number | null; urgent: boolean };
  autoFocus?: boolean;
}) {
  const [property, setProperty] = useState(initial.property_id ? String(initial.property_id) : "");
  return (
    <>
      <div>
        <label className="label" htmlFor="title">What needs to be done?</label>
        <input
          id="title" name="title" className="input" defaultValue={initial.title} required maxLength={300}
          placeholder="e.g. Call the plumber about the leak" autoFocus={autoFocus} autoComplete="off"
        />
      </div>

      <fieldset>
        <legend className="label">Who should do it?</legend>
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <label key={p.id} className="chip pick relative pl-2">
              <input type="radio" name="assignee_id" value={p.id} defaultChecked={initial.assignee_id === p.id} />
              <Avatar name={p.name} color={p.color} size={28} />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="property_id">Property</label>
        <select
          id="property_id" name="property_id" className="input" value={property}
          onChange={(e) => setProperty(e.target.value)}
        >
          <option value="">No property</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}{p.town ? ` — ${p.town}` : ""}
            </option>
          ))}
          <option value="new">＋ Add a new property…</option>
        </select>
        {property === "new" && (
          <input
            name="new_property" className="input mt-3" placeholder="New property name or address"
            aria-label="New property name" required autoFocus maxLength={200}
          />
        )}
      </div>

      <label className="card flex min-h-14 cursor-pointer items-center gap-3 px-4 has-checked:border-red-300 has-checked:bg-red-50">
        <input type="checkbox" name="urgent" defaultChecked={initial.urgent} className="h-6 w-6 accent-red-600" />
        <span className="flex-1 font-semibold text-slate-900">Urgent</span>
        <Icon name="flag" className="text-red-600" />
      </label>

      <div>
        <label className="label" htmlFor="description">Details <span className="font-normal text-slate-500">(optional)</span></label>
        <textarea id="description" name="description" rows={4} className="input" defaultValue={initial.description} maxLength={10000} />
      </div>

      <div>
        <label className="label" htmlFor="link_url">Link <span className="font-normal text-slate-500">(optional)</span></label>
        <input
          id="link_url" name="link_url" className="input" defaultValue={initial.link_url} inputMode="url"
          autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://"
        />
      </div>
    </>
  );
}

export function TaskForm({
  people,
  properties,
  meId,
  task,
  defaultPropertyId,
  dueChoices,
  defaultDue,
}: {
  people: FormPerson[];
  properties: FormProperty[];
  meId: number;
  task?: FormTask;
  defaultPropertyId?: number;
  dueChoices: { label: string; value: string }[];
  defaultDue: string;
}) {
  const router = useRouter();
  const [due, setDue] = useState(task ? (task.due_date ?? "") : defaultDue);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status) return;
    setError(null);
    setStatus("Saving…");
    try {
      const fd = new FormData(e.currentTarget);
      fd.delete("files");
      const res = task ? await updateTask(task.id, fd) : await createTask(fd);
      if (res.error || !res.id) {
        setError(res.error ?? "Something went wrong. Please try again.");
        setStatus(null);
        return;
      }
      const problems: string[] = [];
      for (const [i, original] of files.entries()) {
        setStatus(`Uploading file ${i + 1} of ${files.length}…`);
        const file = await prepareFile(original);
        if (file.size > MAX_UPLOAD) {
          problems.push(`“${file.name}” is too big (limit 4 MB).`);
          continue;
        }
        const up = new FormData();
        up.set("file", file);
        const r = await uploadAttachment(res.id, up).catch(() => ({ error: `“${file.name}” could not be uploaded.` }));
        if (r?.error) problems.push(r.error);
      }
      if (problems.length) window.alert(`The task was saved, but:\n\n${problems.join("\n")}`);
      router.replace(`/tasks/${res.id}`);
      router.refresh();
    } catch {
      setError("Could not save. Please check your internet connection and try again.");
      setStatus(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-7">
      <TaskFields
        people={people}
        properties={properties}
        autoFocus={!task}
        initial={{
          title: task?.title ?? "",
          description: task?.description ?? "",
          link_url: task?.link_url ?? "",
          assignee_id: task ? task.assignee_id : meId,
          property_id: task ? task.property_id : (defaultPropertyId ?? null),
          urgent: task?.urgent ?? false,
        }}
      />

      <div>
        <label className="label" htmlFor="due_date">Due date</label>
        <div className="mb-3 flex flex-wrap gap-2">
          {dueChoices.map((c) => (
            <button
              key={c.label} type="button" onClick={() => setDue(c.value)}
              aria-pressed={due === c.value}
              className={`chip ${due === c.value ? "chip-on" : ""}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <input
          id="due_date" name="due_date" type="date" className="input" value={due}
          onChange={(e) => setDue(e.target.value)}
        />
      </div>

      {!task && (
        <>
          <div>
            <label className="label" htmlFor="reminder">Reminder</label>
            <select id="reminder" name="reminder" className="input" defaultValue="none">
              <option value="none">No reminder</option>
              <option value="morning">9 AM on the due date</option>
              <option value="daybefore">9 AM the day before</option>
            </select>
            <p className="mt-2 text-sm text-slate-500">You can add more reminders after saving.</p>
          </div>

          <div>
            <span className="label">Photos or files <span className="font-normal text-slate-500">(optional)</span></span>
            <input
              ref={fileInput} type="file" name="files" multiple className="sr-only" tabIndex={-1}
              aria-label="Choose photos or files"
              onChange={(e) => {
                setFiles((f) => [...f, ...Array.from(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            {files.length > 0 && (
              <ul className="card mb-3 divide-y divide-slate-100">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 pr-2 pl-4">
                    <Icon name="clip" size={18} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="shrink-0 text-sm text-slate-500">{fileSize(f.size)}</span>
                    <button
                      type="button" aria-label={`Remove ${f.name}`} className="btn btn-sm border-0 px-2"
                      onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                    >
                      <Icon name="x" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn w-full" onClick={() => fileInput.current?.click()}>
              <Icon name="clip" /> Add photo or file
            </button>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={!!status}>
        {status ?? (task ? "Save changes" : "Add task")}
      </button>
    </form>
  );
}
